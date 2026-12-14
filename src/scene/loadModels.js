import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { DEFAULT_PROFILE_ID, LAYOUT_PROFILES, PRODUCTS, STAGE_CONFIG } from '../config/products.js';
import { createPhoneStand } from './createPhoneStand.js';
import { batchStaticMeshes } from './batchStaticMeshes.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function hash2D(ix, iy) {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function tileableValueNoise(x, y, cells) {
  const fx = x * cells;
  const fy = y * cells;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const wx0 = ((x0 % cells) + cells) % cells;
  const wy0 = ((y0 % cells) + cells) % cells;
  const wx1 = (wx0 + 1) % cells;
  const wy1 = (wy0 + 1) % cells;
  const n00 = hash2D(wx0, wy0);
  const n10 = hash2D(wx1, wy0);
  const n01 = hash2D(wx0, wy1);
  const n11 = hash2D(wx1, wy1);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function createOrangePeelNormalMap({ size = 256, cells = 24, strength = 1.0, repeat = 1 } = {}) {
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const h1 = tileableValueNoise(u, v, cells);
      const h2 = tileableValueNoise(u + 0.37, v + 0.61, cells * 2);
      heights[y * size + x] = h1 * 0.72 + h2 * 0.28;
    }
  }
  const data = new Uint8Array(size * size * 4);
  const scale = strength * 2.4;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * scale;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * scale;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function ensureWorldBoxUVs(geometry, uvScale = 2.0) {
  if (!geometry?.attributes?.position || geometry.userData._boxUvApplied) return;
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  const pos = geometry.attributes.position;
  const nrm = geometry.attributes.normal;
  const count = pos.count;
  const uvs = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const ax = nrm ? Math.abs(nrm.getX(i)) : 0;
    const ay = nrm ? Math.abs(nrm.getY(i)) : 1;
    const az = nrm ? Math.abs(nrm.getZ(i)) : 0;
    if (ax >= ay && ax >= az) {
      uvs[i * 2] = pz * uvScale;
      uvs[i * 2 + 1] = py * uvScale;
    } else if (ay >= ax && ay >= az) {
      uvs[i * 2] = px * uvScale;
      uvs[i * 2 + 1] = pz * uvScale;
    } else {
      uvs[i * 2] = px * uvScale;
      uvs[i * 2 + 1] = py * uvScale;
    }
  }
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.userData._boxUvApplied = true;
}

export async function loadModels(scene, renderer, onProgress, quality = {}) {
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('./decoders/draco/');

  const ktx2Loader = new KTX2Loader();
  ktx2Loader.setTranscoderPath('./decoders/basis/');
  ktx2Loader.detectSupport(renderer);

  const workers = Math.min(4, Math.max(1, Math.floor((navigator.hardwareConcurrency || 4) / 2)));
  dracoLoader.setWorkerLimit(workers);
  ktx2Loader.setWorkerLimit(workers);

  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);
  gltfLoader.setKTX2Loader(ktx2Loader);

  const maxAnisotropy = Math.min(
    quality.maxAnisotropy ?? 8,
    renderer.capabilities.getMaxAnisotropy(),
  );

  const textureLoader = new THREE.TextureLoader();
  const glbProducts = PRODUCTS.filter((p) => Boolean(p.modelPath));

  const progressMap = new Map(glbProducts.map((p) => [p.id, 0]));
  const reportProgress = () => {
    if (!onProgress) return;
    let sum = 0;
    for (const v of progressMap.values()) sum += v;
    onProgress(sum / Math.max(1, glbProducts.length));
  };

  const loadBatteryNormal = () =>
    new Promise((resolve) => {
      textureLoader.load(
        './models/textures/Battery_normal.webp',
        (tex) => {
          tex.flipY = false;
          tex.colorSpace = THREE.NoColorSpace;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.anisotropy = Math.min(4, maxAnisotropy);
          resolve(tex);
        },
        undefined,
        () => resolve(null),
      );
    });

  const loadGLB = (product) =>
    new Promise((resolve, reject) => {
      gltfLoader.load(
        product.modelPath,
        (gltf) => {
          progressMap.set(product.id, 1);
          reportProgress();
          resolve(gltf);
        },
        (evt) => {
          if (evt.lengthComputable && evt.total > 0) {
            progressMap.set(product.id, Math.min(0.98, evt.loaded / evt.total));
            reportProgress();
          }
        },
        (err) => reject(err),
      );
    });

  const [batteryNormalTex, ...gltfs] = await Promise.all([
    loadBatteryNormal(),
    ...glbProducts.map((p) => loadGLB(p)),
  ]);

  const assetTextures = new Set();
  for (const gltf of gltfs) {
    gltf.scene.traverse(obj => {
      if (!obj.isMesh) return;
      for (const material of Array.isArray(obj.material) ? obj.material : [obj.material]) {
        for (const value of Object.values(material)) {
          if (value?.isTexture) assetTextures.add(value);
        }
      }
    });
  }

  const productsGroup = new THREE.Group();
  productsGroup.name = 'BaazProducts';
  scene.add(productsGroup);

  const entries = {};
  const hitProxies = [];
  const emissiveRecords = [];
  const proceduralDisposables = [];
  let scooterMixer = null;
  let scooterParkActions = [];
  let scooterUprightMix = 0;
  let headlightAnchorObj = null;
  let v1HeadlightAnchorObj = null;
  let activeGeneration = '2.0';
  let v1Promise = null;

  for (const config of PRODUCTS) {
    if (!config.modelPath && config.id === 'phone') {
      const phoneBuild = createPhoneStand(config, maxAnisotropy);
      productsGroup.add(phoneBuild.entry.group);
      entries[config.id] = phoneBuild.entry;
      if (phoneBuild.hitProxies) hitProxies.push(...phoneBuild.hitProxies);
      if (phoneBuild.emissiveRecord) emissiveRecords.push(phoneBuild.emissiveRecord);
      if (phoneBuild.emissiveRecords) emissiveRecords.push(...phoneBuild.emissiveRecords);
      proceduralDisposables.push(() => phoneBuild.dispose());
    }
  }

  glbProducts.forEach((config, idx) => {
    const gltf = gltfs[idx];
    const rootModel = gltf.scene;

    if (config.id === 'scooter') {
      // Align Scooter v2 (+Z front, -Z rear) to local -X front to match staging & hit proxies
      rootModel.rotation.y = -Math.PI / 2;

      // Wire all ParkToUpright rig & side-stand clips (t=0 parked lean + side stand down, t=duration upright + stand retracted)
      if (gltf.animations && gltf.animations.length > 0) {
        scooterMixer = new THREE.AnimationMixer(rootModel);
        scooterParkActions = gltf.animations.map((clip) => {
          const action = scooterMixer.clipAction(clip);
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
          action.play();
          action.paused = true;
          // Measure scale & ground offset in exact upright rest pose so height matches spec
          action.time = Math.max(0.001, clip.duration);
          return action;
        });
        scooterMixer.update(0);
      }
    }

    rootModel.updateMatrixWorld(true);

    const rawBox = new THREE.Box3().setFromObject(rootModel);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    const scaleFactor = config.targetHeight / Math.max(rawSize.y, 0.0001);
    rootModel.scale.multiplyScalar(scaleFactor);
    rootModel.updateMatrixWorld(true);

    const scaledBox = new THREE.Box3().setFromObject(rootModel);
    const scaledSize = scaledBox.getSize(new THREE.Vector3());
    const scaledCenter = scaledBox.getCenter(new THREE.Vector3());

    // Ground at y = 0 and center horizontally on wrapper origin
    rootModel.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);

    // Start scooter in Parked pose (leaning on deployed side stand)
    if (config.id === 'scooter' && scooterParkActions.length > 0 && scooterMixer) {
      for (const action of scooterParkActions) {
        action.time = 0;
      }
      scooterMixer.update(0);
      rootModel.updateMatrixWorld(true);
    }

    const wrapper = new THREE.Group();
    wrapper.name = `Product_${config.id}`;
    wrapper.position.set(...config.position);
    wrapper.rotation.y = config.rotationY;
    wrapper.userData.productId = config.id;
    wrapper.userData.size = scaledSize;
    wrapper.add(rootModel);

    // 3D world anchor node for projected leader-line callout
    const anchorNode = new THREE.Object3D();
    anchorNode.position.set(
      config.anchorRatio[0] * scaledSize.x,
      config.anchorRatio[1] * scaledSize.y,
      config.anchorRatio[2] * scaledSize.z,
    );
    wrapper.add(anchorNode);

    // Invisible raycast-only hit proxies (60 triangles total vs 1.15M+ CAD tris)
    const hitProxyMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });

    if (config.id === 'scooter') {
      const frontProxy = new THREE.Mesh(
        new THREE.BoxGeometry(scaledSize.x * 0.48, scaledSize.y * 1.0, scaledSize.z * 1.0),
        hitProxyMat,
      );
      frontProxy.position.set(-scaledSize.x * 0.26, scaledSize.y * 0.5, 0);
      frontProxy.castShadow = false;
      frontProxy.receiveShadow = false;
      frontProxy.userData.productId = config.id;
      frontProxy.userData.isHitProxy = true;
      frontProxy.layers.set(2);
      wrapper.add(frontProxy);
      hitProxies.push(frontProxy);

      const rearProxy = new THREE.Mesh(
        new THREE.BoxGeometry(scaledSize.x * 0.58, scaledSize.y * 0.72, scaledSize.z * 0.72),
        hitProxyMat,
      );
      rearProxy.position.set(scaledSize.x * 0.21, scaledSize.y * 0.36, 0);
      rearProxy.castShadow = false;
      rearProxy.receiveShadow = false;
      rearProxy.userData.productId = config.id;
      rearProxy.userData.isHitProxy = true;
      rearProxy.layers.set(2);
      wrapper.add(rearProxy);
      hitProxies.push(rearProxy);
    } else {
      const hitProxy = new THREE.Mesh(
        new THREE.BoxGeometry(scaledSize.x * 1.02, scaledSize.y * 1.01, scaledSize.z * 1.02),
        hitProxyMat,
      );
      hitProxy.position.y = scaledSize.y * 0.505;
      hitProxy.castShadow = false;
      hitProxy.receiveShadow = false;
      hitProxy.userData.productId = config.id;
      hitProxy.userData.isHitProxy = true;
      hitProxy.layers.set(2);
      wrapper.add(hitProxy);
      hitProxies.push(hitProxy);
    }

    const materialUpgrades = new Map();
    const upgradeToPhysical = (mat, overrides) => {
      if (materialUpgrades.has(mat)) return materialUpgrades.get(mat);
      const phys = new THREE.MeshPhysicalMaterial({
        name: mat.name,
        color: mat.color ? mat.color.clone() : new THREE.Color(0xffffff),
        map: mat.map || null,
        normalMap: mat.normalMap || null,
        normalScale: mat.normalScale ? mat.normalScale.clone() : new THREE.Vector2(1, 1),
        roughnessMap: mat.roughnessMap || null,
        metalnessMap: mat.metalnessMap || null,
        emissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
        emissiveMap: mat.emissiveMap || null,
        emissiveIntensity: mat.emissiveIntensity ?? 1,
        side: mat.side,
        transparent: mat.transparent,
        opacity: mat.opacity,
        roughness: mat.roughness ?? 0.5,
        metalness: mat.metalness ?? 0.0,
        ...overrides,
      });
      materialUpgrades.set(mat, phys);
      mat.dispose();
      return phys;
    };

    const seenMaterials = new Set();

    rootModel.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.userData.productId = config.id;
      obj.castShadow = true;
      obj.receiveShadow = true;

      if (config.id === 'scooter') {
        const upgradeOne = (m) => {
          if (!m) return m;
          if (m.name === 'Body white' || m.name === 'Body white_decal') {
            return upgradeToPhysical(m, {
              roughness: 0.27,
              metalness: 0.0,
              clearcoat: 0.92,
              clearcoatRoughness: 0.13,
              envMapIntensity: 1.38,
            });
          }
          if (
            m.name === 'Orange' ||
            m.name === 'Orange metallic' ||
            m.name === 'Orange metallic.002'
          ) {
            return upgradeToPhysical(m, {
              roughness: 0.29,
              metalness: 0.23,
              clearcoat: 1.0,
              clearcoatRoughness: 0.12,
              envMapIntensity: 1.6,
            });
          }
          if (
            m.name === 'Grey chassis' ||
            m.name === 'Grey chassis.001' ||
            m.name === 'Grey chassis_decal'
          ) {
            return upgradeToPhysical(m, {
              roughness: 0.3,
              metalness: 0.32,
              clearcoat: 0.58,
              clearcoatRoughness: 0.18,
              envMapIntensity: 1.35,
            });
          }
          if (m.name === 'Black') {
            return upgradeToPhysical(m, {
              color: new THREE.Color(0x111419),
              roughness: 0.18,
              metalness: 0.15,
              clearcoat: 0.85,
              clearcoatRoughness: 0.1,
              envMapIntensity: 1.4,
            });
          }
          if (m.name === 'Headstock glass') {
            // Clearcoat transparent glass avoids Three.js's expensive full-scene transmission pre-pass
            return upgradeToPhysical(m, {
              color: new THREE.Color(0xeef4fb),
              roughness: 0.04,
              metalness: 0.05,
              clearcoat: 1.0,
              clearcoatRoughness: 0.04,
              transparent: true,
              opacity: 0.28,
              depthWrite: false,
              envMapIntensity: 1.65,
            });
          }
          if (m.name === 'Screen cover' && !STAGE_CONFIG.refractiveScreenGlass) {
            return upgradeToPhysical(m, {
              roughness: 0.025,
              metalness: 0.0,
              clearcoat: 1.0,
              clearcoatRoughness: 0.025,
              transparent: true,
              opacity: 0.12,
              depthWrite: false,
              envMapIntensity: 1.4,
            });
          }
          return m;
        };

        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map(upgradeOne);
        } else {
          obj.material = upgradeOne(obj.material);
        }
      }

      // Upgrade Swap Station's transparent glass / polycarbonate covers (exported as OPAQUE from Blender)
      if (config.id === 'swapStation') {
        const upgradeSwapGlass = (m) => {
          if (!m) return m;
          const lower = (m.name || '').toLowerCase();
          if (m.name === 'Opaque(202,209,238)' || lower.includes('glass')) {
            return upgradeToPhysical(m, {
              color: new THREE.Color(0xdce8f8),
              transparent: true,
              opacity: 0.16,
              roughness: 0.05,
              metalness: 0.05,
              clearcoat: 1.0,
              clearcoatRoughness: 0.04,
              depthWrite: false,
              envMapIntensity: 1.55,
            });
          }
          if (m.name === 'Dark PC') {
            return upgradeToPhysical(m, {
              color: new THREE.Color(0x0d121a),
              transparent: true,
              opacity: 0.36,
              roughness: 0.07,
              metalness: 0.08,
              clearcoat: 1.0,
              clearcoatRoughness: 0.05,
              depthWrite: false,
              envMapIntensity: 1.45,
            });
          }
          return m;
        };
        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map(upgradeSwapGlass);
        } else {
          obj.material = upgradeSwapGlass(obj.material);
        }
      }

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      if (mats.every((m) => m && m.transparent)) {
        obj.castShadow = false;
      }
      for (const mat of mats) {
        if (!mat || seenMaterials.has(mat)) continue;
        seenMaterials.add(mat);

        // Cap anisotropic filtering by slot importance so decals stay crisp without 16x sampling everywhere
        const colorAniso = Math.min(8, maxAnisotropy);
        const mapAniso = Math.min(4, maxAnisotropy);
        for (const slot of ['map', 'emissiveMap']) {
          const t = mat[slot];
          if (t && t.isTexture) {
            t.anisotropy = colorAniso;
            t.needsUpdate = true;
          }
        }
        for (const slot of ['normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) {
          const t = mat[slot];
          if (t && t.isTexture) {
            t.anisotropy = mapAniso;
            t.needsUpdate = true;
          }
        }

        // The source GLBs mark some molded polymers as conductors. Keep their
        // diffuse body color under the studio lights and broaden the highlight.
        if (config.id === 'battery' && (mat.name === 'Rubber' || mat.name === 'Black plastic')) {
          mat.metalness = 0;
          mat.roughness = mat.name === 'Rubber' ? 0.78 : 0.42;
        }
        if (config.id === 'swapStation' && mat.name === 'Dark PC') {
          mat.metalness = 0;
          mat.roughness = 0.39;
        }

        // Wire Battery's external normal map & brushed aluminum sheen
        if (config.id === 'battery' && mat.name === 'Bat body') {
          mat.metalness = 0.78;
          mat.roughness = 0.34;
          if (batteryNormalTex) {
            mat.normalMap = batteryNormalTex;
            mat.normalScale = new THREE.Vector2(0.48, 0.48);
            mat.needsUpdate = true;
          }
        }

        // Calibrate scooter v2 rubbers, chrome, wheels, seat leather & dash screen
        if (config.id === 'scooter') {
          if (mat.name === 'Black rubber' || mat.name === 'tire' || mat.name === 'Procedural Rubber') {
            mat.color.setHex(0x121419);
            mat.roughness = 0.8;
            mat.metalness = 0.02;
            mat.envMapIntensity = 0.85;
            if (mat.normalMap && mat.normalScale) {
              mat.normalScale.set(1.25, 1.25);
            }
          } else if (mat.name === 'Matte black' || mat.name === 'Plastic' || mat.name === 'dark grey black') {
            mat.metalness = 0;
            mat.roughness = Math.max(mat.roughness ?? 0.48, 0.42);
            mat.envMapIntensity = 1.05;
          } else if (mat.name === 'chrome' || mat.name === 'Chrome') {
            mat.roughness = 0.05;
            mat.metalness = 1.0;
            mat.envMapIntensity = 1.75;
          } else if (mat.name === 'Black metalliic' || mat.name === 'wheel black') {
            mat.color.setHex(0x11141a);
            mat.roughness = 0.2;
            mat.metalness = 0.72;
            mat.envMapIntensity = 1.48;
          } else if (mat.name === 'Seat upholstery') {
            mat.roughness = 0.74;
            mat.envMapIntensity = 0.94;
          } else if (mat.name === 'Leather Fabric - Black 70') {
            mat.envMapIntensity = 0.92;
          } else if (mat.name === 'Screen') {
            mat.emissiveIntensity = 0.82;
            mat.roughness = 0.06;
            mat.envMapIntensity = 1.2;
          } else if (mat.name === 'LED Lights') {
            // Balanced HDR emissive prevents sub-pixel bloom fireflies during rotation
            mat.color.setHex(0xffffff);
            mat.emissive = new THREE.Color(0xf8fbff);
            mat.emissiveIntensity = 3.8;
          } else if (mat.name === 'Reflector') {
            // Even circular headlight reflector disc — calmer base-state bloom, full punch in Center Stage
            mat.color.setHex(0xffffff);
            mat.emissive = new THREE.Color(0xf5f9ff);
            mat.emissiveIntensity = 2.05;
          } else if ('envMapIntensity' in mat && !(mat instanceof THREE.MeshPhysicalMaterial)) {
            mat.envMapIntensity = 1.18;
          }
        }

        // Reveal diagonal ribbing & brushed chassis depth on Swap Station while keeping front fascia satin-clean
        if (config.id === 'swapStation') {
          if (mat.name === 'SS Doors') {
            mat.roughness = 0.41;
            mat.metalness = 0.23;
            mat.envMapIntensity = 1.38;
          } else if (mat.name === 'SS front') {
            // Satin anodized finish suppresses harsh glare on front canopy bevels
            mat.roughness = 0.44;
            mat.metalness = 0.16;
            mat.envMapIntensity = 1.0;
          } else if (mat.name === 'SS body') {
            mat.roughness = 0.28;
            mat.metalness = 0.12;
            mat.envMapIntensity = 1.24;
          }
        }

        // Calibrated studio environment reflections on remaining metals & painted bodies
        if ('envMapIntensity' in mat && config.id !== 'scooter' && config.id !== 'swapStation') {
          if (mat.name === 'chrome' || mat.name === 'Metal' || mat.name === 'Bolts') {
            mat.envMapIntensity = 1.48;
          } else if (mat.name === 'Orange' || mat.name === 'Bat body') {
            mat.envMapIntensity = 1.38;
          } else {
            mat.envMapIntensity = 1.02;
          }
        }

        // Tone Swap Station screen base emissive so embedded UI graphics remain legible in daylight
        if (config.id === 'swapStation' && mat.name === 'SS Screen') {
          mat.emissiveIntensity = 0.45;
        }

        // Capture emissive parts (Swap Station screen, Scooter dashboard/lights)
        if (
          mat.emissive &&
          (mat.emissive.r > 0.02 ||
            mat.emissive.g > 0.02 ||
            mat.emissive.b > 0.02 ||
            mat.emissiveMap)
        ) {
          emissiveRecords.push({
            productId: config.id,
            material: mat,
            baseIntensity: mat.emissiveIntensity ?? 1.0,
            spotBoost: mat.name === 'Reflector' ? 1.98 : mat.name === 'SS Screen' ? 1.15 : 1.4,
          });
        }
      }
    });

    const rigBones = {};
    if (config.id === 'scooter') {
      rootModel.traverse((obj) => {
        if (obj.name) rigBones[obj.name] = obj;
      });
    }

    // Attach dedicated smooth circular optical glow halo to Scooter's headlight Reflector
    if (config.id === 'scooter') {
      let reflectorMesh = null;
      rootModel.traverse((obj) => {
        if (!obj.isMesh || reflectorMesh) return;
        const ms = Array.isArray(obj.material) ? obj.material : [obj.material];
        if (ms.some((m) => m && (m.name === 'Reflector' || m.name === 'LED Lights'))) {
          reflectorMesh = obj;
        }
      });
      if (reflectorMesh && reflectorMesh.parent) {
        const geo = reflectorMesh.geometry;
        const posAttr = geo.attributes.position;
        const idxAttr = geo.index;
        const ms = Array.isArray(reflectorMesh.material)
          ? reflectorMesh.material
          : [reflectorMesh.material];
        const reflMatIdx = ms.findIndex((m) => m && m.name === 'Reflector');
        const reflBox = new THREE.Box3();
        const tmpV = new THREE.Vector3();

        if (posAttr && geo.groups && geo.groups.length > 0 && reflMatIdx >= 0) {
          for (const grp of geo.groups) {
            if (grp.materialIndex !== reflMatIdx) continue;
            const end = grp.start + grp.count;
            for (let i = grp.start; i < end; i++) {
              const vi = idxAttr ? idxAttr.getX(i) : i;
              tmpV.fromBufferAttribute(posAttr, vi);
              reflBox.expandByPoint(tmpV);
            }
          }
        }
        if (reflBox.isEmpty()) {
          geo.computeBoundingBox();
          if (geo.boundingBox) reflBox.copy(geo.boundingBox);
        }

        // Compute exact Reflector lens center & guaranteed outward-facing normal
        const rCenter = reflBox.getCenter(new THREE.Vector3());
        headlightAnchorObj = new THREE.Object3D();
        headlightAnchorObj.name = 'HeadlightGlowAnchor';
        headlightAnchorObj.position.copy(rCenter);
        reflectorMesh.add(headlightAnchorObj);

        // The reflector disc is 55 model units across and 8 deep along X.
        // Its emitting face is local -X, including the steering fork transform.
        headlightAnchorObj.userData.localForward = new THREE.Vector3(-1, 0, 0);
      }
    }

    // Without multi-draw, keep the original GPU instances: expanding them into
    // BatchedMesh's fallback draws would be slower on unsupported browsers.
    if (config.id === 'swapStation' && renderer.extensions.has('WEBGL_multi_draw')) {
      batchStaticMeshes(rootModel);
    }
    productsGroup.add(wrapper);

    entries[config.id] = {
      config,
      group: wrapper,
      v2Root: rootModel,
      v2Animations: gltf.animations || [],
      v1Root: null,
      anchorNode,
      rigBones,
    };

    // Add companion horizontal Battery 2.0 model for the staggered default profile (with independent debug controls)
    if (config.id === 'battery') {
      const horizClone = rootModel.clone(true);
      // Keep resting materials discard-free for hardware Early-Z; swap to screen-door clones only mid-slide.
      const clonedMatMap = new Map();
      const slideMatMap = new Map();
      const horizMeshes = [];
      const slideCoverage = { value: 1 };

      const getSlideClone = (baseMat) => {
        if (!baseMat) return baseMat;
        if (!slideMatMap.has(baseMat)) {
          const slideMat = baseMat.clone();
          slideMat.customProgramCacheKey = () => 'slideCoverage';
          slideMat.onBeforeCompile = (shader) => {
            shader.uniforms.uSlideCoverage = slideCoverage;
            shader.fragmentShader = 'uniform float uSlideCoverage;\n' + shader.fragmentShader.replace(
              '#include <alphatest_fragment>',
              `#include <alphatest_fragment>
               float threshold = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
               if (threshold >= uSlideCoverage) discard;`,
            );
          };
          slideMat.needsUpdate = true;
          slideMatMap.set(baseMat, slideMat);
        }
        return slideMatMap.get(baseMat);
      };

      horizClone.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
        const cloneMat = (m) => {
          if (!m) return m;
          if (!clonedMatMap.has(m)) clonedMatMap.set(m, m.clone());
          return clonedMatMap.get(m);
        };
        if (Array.isArray(obj.material)) {
          const baseMats = obj.material.map(cloneMat);
          const slideMats = baseMats.map(getSlideClone);
          obj.material = baseMats;
          horizMeshes.push({ mesh: obj, baseMat: baseMats, slideMat: slideMats });
        } else {
          const baseMat = cloneMat(obj.material);
          const slideMat = getSlideClone(baseMat);
          obj.material = baseMat;
          horizMeshes.push({ mesh: obj, baseMat, slideMat });
        }
      });

      const horizPivot = new THREE.Group();
      horizPivot.add(horizClone);
      horizClone.position.set(0, 0, 0);
      // Roll 90 deg around local Y then tip 90 deg around Z so handles face upwards instead of sideways
      horizClone.rotation.order = 'ZYX';
      horizClone.rotation.set(0, Math.PI / 2, Math.PI / 2);
      horizPivot.updateMatrixWorld(true);
      const hBox = new THREE.Box3().setFromObject(horizPivot);
      const hCenter = hBox.getCenter(new THREE.Vector3());
      const hSize = hBox.getSize(new THREE.Vector3());
      horizClone.position.set(-hCenter.x, -hBox.min.y, -hCenter.z);

      proceduralDisposables.push(() => {
        for (const m of slideMatMap.values()) m.dispose();
        slideMatMap.clear();
      });

      const hDef = LAYOUT_PROFILES[DEFAULT_PROFILE_ID].batteryHoriz;
      const horizWrapper = new THREE.Group();
      horizWrapper.name = 'Product_batteryHoriz';
      horizWrapper.position.set(...hDef.position);
      horizWrapper.rotation.set(
        THREE.MathUtils.degToRad(hDef.rotationDeg[0]),
        THREE.MathUtils.degToRad(hDef.rotationDeg[1]),
        THREE.MathUtils.degToRad(hDef.rotationDeg[2]),
      );
      horizWrapper.scale.setScalar(hDef.scale ?? 1);
      horizWrapper.visible = Boolean(hDef.visible);
      horizWrapper.userData.productId = 'battery';
      horizWrapper.userData.profileVisible = Boolean(hDef.visible);
      horizWrapper.userData.baseScale = hDef.scale ?? 1;
      horizWrapper.userData.size = hSize;
      horizWrapper.add(horizPivot);

      // Layer-2 hitProxy so hovering/clicking the horizontal battery also highlights & selects the Battery stack
      const horizHitProxy = new THREE.Mesh(
        new THREE.BoxGeometry(hSize.x * 1.06, hSize.y * 1.12, hSize.z * 1.06),
        hitProxyMat,
      );
      horizHitProxy.position.y = hSize.y * 0.52;
      horizHitProxy.userData.productId = 'battery';
      horizHitProxy.userData.isHitProxy = true;
      horizHitProxy.layers.set(2);
      horizPivot.add(horizHitProxy);
      hitProxies.push(horizHitProxy);

      // Parent horizontal battery directly to the main upright Battery group so they move, outline, and retreat together!
      productsGroup.add(horizWrapper);
      wrapper.updateMatrixWorld(true);
      horizWrapper.updateMatrixWorld(true);
      wrapper.attach(horizWrapper);

      entries.batteryHoriz = {
        config: { ...config, id: 'batteryHoriz', centerStageEnabled: false },
        group: horizWrapper,
        v2Root: horizPivot,
        innerPivot: horizPivot,
        hitProxy: horizHitProxy,
        slideOffset: new THREE.Vector3(),
        anchorNode: null,
        rigBones: {},
        slideCoverage,
        slideMatMap,
        horizMeshes,
        usingSlideMat: false,
      };
    }
  });

  // Track every product's original material color & envMapIntensity for deep unlit dimming in Center Stage
  const dimRecords = [];
  const stackGain = { value: 1 };
  const darkTint = new THREE.Color(0x020305);
  for (const [productId, entry] of Object.entries(entries)) {
    const seen = new Set();
    entry.group.traverse((obj) => {
      if (!obj.isMesh || obj.userData?.isHitProxy || obj.userData?.isDigitalOverlay) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || seen.has(m)) continue;
        seen.add(m);
        if (productId === 'phone') {
          // Attenuate the finished surface, including the direct rim reflection.
          m.onBeforeCompile = shader => {
            shader.uniforms.stackGain = stackGain;
            shader.fragmentShader = 'uniform float stackGain;\n' + shader.fragmentShader.replace(
              '#include <opaque_fragment>', 'outgoingLight *= stackGain;\n#include <opaque_fragment>');
          };
        }
        dimRecords.push({
          productId,
          material: m,
          baseColor: m.color ? m.color.clone() : null,
          baseEnv: typeof m.envMapIntensity === 'number' ? m.envMapIntensity : 1.0,
        });
      }
    });
  }

  let dracoLoaderRef = dracoLoader;
  const disposeDraco = () => {
    if (dracoLoaderRef) {
      dracoLoaderRef.dispose();
      dracoLoaderRef = null;
    }
  };
  ktx2Loader.dispose();

  const glowWorldPos = new THREE.Vector3();
  const glowForward = new THREE.Vector3();
  const glowToCam = new THREE.Vector3();

  let lastDimId;
  let lastDimMix;
  let lastEnvironmentIntensity;

  const v1MaterialRefs = {
    white: new Set(),
    amber: new Set(),
    doors: new Set(),
    battery: new Set(),
    glossBlack: new Set(),
  };
  const v1ScaleRoots = {};
  const matDimRecords = new WeakMap();
  let pendingGen1Settings = null;

  const syncGen1DimRecord = (mat) => {
    const rec = mat ? matDimRecords.get(mat) : null;
    if (!rec) return;
    if (rec.baseColor && mat.color) rec.baseColor.copy(mat.color);
    if (typeof mat.envMapIntensity === 'number') rec.baseEnv = mat.envMapIntensity;
  };

  const applyGen1Settings = (settings) => {
    if (!settings) return;
    pendingGen1Settings = { ...settings };

    for (const mat of v1MaterialRefs.white) {
      if (settings.whiteColor) mat.color.set(settings.whiteColor);
      if (typeof settings.whiteRoughness === 'number') mat.roughness = settings.whiteRoughness;
      if (typeof settings.peelScale === 'number') {
        mat.normalScale?.setScalar(settings.peelScale);
        mat.clearcoatNormalScale?.setScalar(settings.peelScale * 1.5);
      }
      syncGen1DimRecord(mat);
    }
    for (const mat of v1MaterialRefs.amber) {
      if (settings.amberColor) mat.color.set(settings.amberColor);
      if (typeof settings.peelScale === 'number') {
        mat.normalScale?.setScalar(settings.peelScale);
        mat.clearcoatNormalScale?.setScalar(settings.peelScale * 1.5);
      }
      syncGen1DimRecord(mat);
    }
    for (const mat of v1MaterialRefs.glossBlack) {
      if (typeof settings.peelScale === 'number') {
        mat.normalScale?.setScalar(settings.peelScale * 0.85);
      }
      syncGen1DimRecord(mat);
    }
    for (const mat of v1MaterialRefs.doors) {
      if (settings.doorColor) mat.color.set(settings.doorColor);
      if (typeof settings.doorRoughness === 'number') mat.roughness = settings.doorRoughness;
      if (typeof settings.doorBumpScale === 'number') {
        mat.normalScale?.setScalar(settings.doorBumpScale);
      }
      syncGen1DimRecord(mat);
    }
    for (const mat of v1MaterialRefs.battery) {
      if (settings.batteryColor) mat.color.set(settings.batteryColor);
      if (typeof settings.batteryRoughness === 'number') mat.roughness = settings.batteryRoughness;
      syncGen1DimRecord(mat);
    }

    const scaleMap = {
      scooter: settings.scooterScale,
      swapStation: settings.swapScale,
      battery: settings.batteryScale,
    };
    for (const [id, mult] of Object.entries(scaleMap)) {
      const root = v1ScaleRoots[id];
      if (!root || typeof mult !== 'number' || !root.userData.baseV1Scale) continue;
      root.scale.setScalar(root.userData.baseV1Scale * mult);
      root.updateMatrixWorld(true);
    }
    lastDimId = undefined;
  };
  let lastEmissiveMix;
  let lastEmissiveId;

  const ensureV1Loaded = (morphEffect) => {
    if (v1Promise) return v1Promise;
    v1Promise = (async () => {
      const v1Products = PRODUCTS.filter((p) => Boolean(p.v1ModelPath));
      if (v1Products.length === 0) {
        disposeDraco();
        return true;
      }

      if (!dracoLoaderRef) {
        dracoLoaderRef = new DRACOLoader();
        dracoLoaderRef.setDecoderPath('./decoders/draco/');
        dracoLoaderRef.setWorkerLimit(workers);
      }

      const v1Loader = new GLTFLoader();
      v1Loader.setDRACOLoader(dracoLoaderRef);

      const loadOne = (p) =>
        new Promise((resolve, reject) => {
          v1Loader.load(p.v1ModelPath, resolve, undefined, reject);
        });

      let v1Gltfs;
      try {
        v1Gltfs = await Promise.all(v1Products.map(loadOne));
      } finally {
        disposeDraco();
      }

      const colorAniso = Math.min(8, maxAnisotropy);
      const mapAniso = Math.min(4, maxAnisotropy);

      const fineOrangePeelMap = createOrangePeelNormalMap({
        size: 128,
        cells: 32,
        strength: 0.45,
        repeat: 12,
      });
      fineOrangePeelMap.anisotropy = mapAniso;
      const coarseDoorPeelMap = createOrangePeelNormalMap({
        size: 128,
        cells: 24,
        strength: 1.35,
        repeat: 8,
      });
      coarseDoorPeelMap.anisotropy = mapAniso;
      assetTextures.add(fineOrangePeelMap);
      assetTextures.add(coarseDoorPeelMap);

      v1Products.forEach((config, idx) => {
        const gltf = v1Gltfs[idx];
        const v1Root = gltf.scene;
        const entry = entries[config.id];
        if (!entry) return;

        if (config.id === 'scooter') {
          v1Root.rotation.y = -Math.PI / 2;
        }
        v1Root.updateMatrixWorld(true);

        const rawBox = new THREE.Box3().setFromObject(v1Root);
        const rawSize = rawBox.getSize(new THREE.Vector3());
        const targetH = config.v1TargetHeight ?? config.targetHeight;
        const scaleFactor = targetH / Math.max(rawSize.y, 0.0001);
        v1Root.scale.multiplyScalar(scaleFactor);
        v1Root.updateMatrixWorld(true);

        const scaledBox = new THREE.Box3().setFromObject(v1Root);
        const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
        v1Root.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);

        const upgrades = new Map();
        const upgradePhysical = (mat, overrides) => {
          if (upgrades.has(mat)) return upgrades.get(mat);
          const phys = new THREE.MeshPhysicalMaterial({
            name: mat.name,
            color: mat.color ? mat.color.clone() : new THREE.Color(0xffffff),
            map: mat.map || null,
            normalMap: mat.normalMap || null,
            normalScale: mat.normalScale ? mat.normalScale.clone() : new THREE.Vector2(1, 1),
            roughnessMap: mat.roughnessMap || null,
            metalnessMap: mat.metalnessMap || null,
            emissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
            emissiveMap: mat.emissiveMap || null,
            emissiveIntensity: mat.emissiveIntensity ?? 1,
            side: mat.side,
            transparent: mat.transparent,
            opacity: mat.opacity,
            roughness: mat.roughness ?? 0.5,
            metalness: mat.metalness ?? 0.0,
            ...overrides,
          });
          upgrades.set(mat, phys);
          mat.dispose();
          return phys;
        };

        const seenMats = new Set();
        let v1HeadlightMesh = null;

        v1Root.traverse((obj) => {
          if (!obj.isMesh) return;
          obj.userData.productId = config.id;
          obj.castShadow = true;
          obj.receiveShadow = true;

          const upgradeOne = (m) => {
            if (!m) return m;
            if (m.name === 'Light Reflect.001') {
              return upgradePhysical(m, {
                color: new THREE.Color(0xeef4fb),
                roughness: 0.04,
                metalness: 0.05,
                clearcoat: 1.0,
                clearcoatRoughness: 0.04,
                transparent: true,
                opacity: 0.28,
                depthWrite: false,
                envMapIntensity: 1.65,
              });
            }
            if (m.name.startsWith('Body White')) {
              const phys = upgradePhysical(m, {
                color: new THREE.Color(0xeef1f6),
                roughness: 0.18,
                metalness: 0.06,
                clearcoat: 0.95,
                clearcoatRoughness: 0.10,
                normalMap: fineOrangePeelMap,
                normalScale: new THREE.Vector2(0.06, 0.06),
                clearcoatNormalMap: fineOrangePeelMap,
                clearcoatNormalScale: new THREE.Vector2(0.09, 0.09),
                envMapIntensity: 1.05,
              });
              v1MaterialRefs.white.add(phys);
              return phys;
            }
            if (m.name === 'Car Paint.003' || m.name === 'Suspension Springs.001') {
              const phys = upgradePhysical(m, {
                color: new THREE.Color(0xffac00),
                roughness: 0.25,
                metalness: 0.06,
                clearcoat: 1.0,
                clearcoatRoughness: 0.14,
                normalMap: fineOrangePeelMap,
                normalScale: new THREE.Vector2(0.06, 0.06),
                clearcoatNormalMap: fineOrangePeelMap,
                clearcoatNormalScale: new THREE.Vector2(0.09, 0.09),
                envMapIntensity: 0.92,
              });
              v1MaterialRefs.amber.add(phys);
              return phys;
            }
            if (config.id === 'swapStation' && m.name === 'Paint - Enamel Glossy (Black)') {
              const phys = upgradePhysical(m, {
                color: new THREE.Color(0x050608),
                roughness: 0.62,
                metalness: 0.0,
                specularIntensity: 0.22,
                normalMap: coarseDoorPeelMap,
                normalScale: new THREE.Vector2(0.18, 0.18),
                envMapIntensity: 0.28,
              });
              v1MaterialRefs.doors.add(phys);
              return phys;
            }
            return m;
          };

          obj.material = Array.isArray(obj.material)
            ? obj.material.map(upgradeOne)
            : upgradeOne(obj.material);

          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          if (config.id === 'scooter' && mats.some((m) => m && m.name === 'Car Paint.003')) {
            // Restore hard sheet-metal creases across folded cowl panels while keeping fillets smooth
            const oldGeo = obj.geometry;
            obj.geometry = toCreasedNormals(oldGeo, THREE.MathUtils.degToRad(26));
            oldGeo.dispose();
          }
          if (
            mats.some(
              (m) =>
                m &&
                (m.name.startsWith('Body White') ||
                  m.name === 'Car Paint.003' ||
                  m.name === 'Suspension Springs.001' ||
                  m.name === 'Paint - Enamel Glossy (Black)' ||
                  m.name === 'Gloss Black.004'),
            )
          ) {
            ensureWorldBoxUVs(obj.geometry, 2.0 / Math.max(scaleFactor, 0.001));
          }
          const isDecalObj =
            /decal|logo/i.test(obj.name) ||
            mats.some((m) => m && m.name.startsWith('PPB Decals'));

          if (isDecalObj) {
            obj.castShadow = false;
            obj.receiveShadow = true;
          } else if (mats.every((m) => m && m.transparent)) {
            obj.castShadow = false;
          }

          for (const mat of mats) {
            if (!mat) continue;
            for (const value of Object.values(mat)) {
              if (value?.isTexture) assetTextures.add(value);
            }
            if (seenMats.has(mat)) continue;
            seenMats.add(mat);

            for (const slot of ['map', 'emissiveMap']) {
              const t = mat[slot];
              if (t && t.isTexture) {
                t.anisotropy = colorAniso;
                t.needsUpdate = true;
              }
            }
            for (const slot of ['normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) {
              const t = mat[slot];
              if (t && t.isTexture) {
                t.anisotropy = mapAniso;
                t.needsUpdate = true;
              }
            }

            if (mat.name.startsWith('PPB Decals')) {
              mat.transparent = true;
              mat.depthWrite = false;
              mat.polygonOffset = true;
              mat.polygonOffsetFactor = -2;
              mat.polygonOffsetUnits = -2;
              mat.roughness = 0.36;
              mat.metalness = 0.0;
              mat.needsUpdate = true;
            } else if (config.id === 'swapStation' && mat.name === 'Paint - Enamel Glossy (Black)') {
              // Configured during upgradePhysical above with specularIntensity 0.22 for deep black doors
            } else if (mat.name === 'Gloss Black.004') {
              mat.metalness = 0.05;
              mat.roughness = 0.20;
              mat.normalMap = fineOrangePeelMap;
              mat.normalScale = new THREE.Vector2(0.05, 0.05);
              mat.needsUpdate = true;
              v1MaterialRefs.glossBlack.add(mat);
            } else if (
              mat.name === 'Black Plastic.001' ||
              mat.name === 'Top.001' ||
              mat.name === 'Scratched Black Plastic.002' ||
              mat.name === 'Paint - Enamel Glossy (Black)'
            ) {
              mat.metalness = 0;
              mat.roughness = mat.name.includes('Gloss') ? 0.24 : 0.42;
            } else if (mat.name === 'Old rubber.002') {
              mat.normalMap = null;
              mat.map = null;
              mat.roughnessMap = null;
              mat.transparent = false;
              mat.opacity = 1;
              mat.depthWrite = true;
              mat.color.setHex(0x16191f);
              mat.metalness = 0;
              mat.roughness = 0.84;
              mat.envMapIntensity = 0.82;
              mat.needsUpdate = true;
            } else if (mat.name.startsWith('Seat') || mat.name.startsWith('Leather')) {
              mat.color.setHex(0x16191f);
              mat.metalness = 0;
              mat.roughness = 0.78;
            } else if (config.id === 'battery' && mat.name === 'Metal.001') {
              mat.map = null;
              mat.normalMap = null;
              mat.roughnessMap = null;
              mat.metalnessMap = null;
              mat.color.setHex(0xaeb6c4);
              mat.metalness = 0.0;
              mat.roughness = 0.48;
              mat.envMapIntensity = 0.85;
              mat.needsUpdate = true;
              v1MaterialRefs.battery.add(mat);
            } else if (mat.name === 'screen') {
              mat.emissiveIntensity = 0.55;
              mat.roughness = 0.08;
              mat.metalness = 0.05;
            } else if (mat.name === 'Lights?.002') {
              mat.color.setHex(0xffffff);
              mat.emissive = new THREE.Color(0xf6faff);
              mat.emissiveIntensity = 3.2;
              v1HeadlightMesh = obj;
            }

            if (mat.isMeshStandardMaterial && !mat.envMap && scene.environment) {
              mat.envMap = scene.environment;
              mat.envMapRotation.copy(scene.environmentRotation);
            }

            if (
              mat.emissive &&
              (mat.emissive.r > 0.02 ||
                mat.emissive.g > 0.02 ||
                mat.emissive.b > 0.02 ||
                mat.emissiveMap)
            ) {
              emissiveRecords.push({
                productId: config.id,
                material: mat,
                baseIntensity: mat.emissiveIntensity ?? 1.0,
                spotBoost: mat.name === 'screen' ? 1.15 : 1.4,
              });
            }

            const dimRec = {
              productId: config.id,
              material: mat,
              baseColor: mat.color ? mat.color.clone() : null,
              baseEnv: typeof mat.envMapIntensity === 'number' ? mat.envMapIntensity : 1.0,
            };
            matDimRecords.set(mat, dimRec);
            dimRecords.push(dimRec);
          }
        });

        if (config.id === 'scooter' && v1HeadlightMesh) {
          v1HeadlightMesh.geometry.computeBoundingBox();
          const rBox = v1HeadlightMesh.geometry.boundingBox;
          if (rBox) {
            v1HeadlightAnchorObj = new THREE.Object3D();
            v1HeadlightAnchorObj.name = 'HeadlightGlowAnchorV1';
            v1HeadlightAnchorObj.position.copy(rBox.getCenter(new THREE.Vector3()));
            v1HeadlightMesh.add(v1HeadlightAnchorObj);

            entry.group.updateMatrixWorld(true);
            v1Root.updateMatrixWorld(true);
            const worldFwd = new THREE.Vector3(-1, 0, 0)
              .applyQuaternion(entry.group.getWorldQuaternion(new THREE.Quaternion()))
              .normalize();
            const invQ = v1HeadlightMesh.getWorldQuaternion(new THREE.Quaternion()).invert();
            v1HeadlightAnchorObj.userData.localForward = worldFwd.applyQuaternion(invQ).normalize();
          }
        }

        if (
          (config.id === 'swapStation' || config.id === 'scooter') &&
          renderer.extensions.has('WEBGL_multi_draw')
        ) {
          batchStaticMeshes(v1Root);
        }

        let finalV1Root = null;
        if (config.id === 'battery') {
          const batteryV1Group = new THREE.Group();
          batteryV1Group.name = 'BatteryV1Trio';

          const bat1Pivot = new THREE.Group();
          bat1Pivot.name = 'batteryV1_1_pivot';
          bat1Pivot.position.set(0.08, 0, 0);
          bat1Pivot.rotation.y = THREE.MathUtils.degToRad(-19);
          bat1Pivot.add(v1Root);
          batteryV1Group.add(bat1Pivot);

          const upright2 = v1Root.clone(true);
          upright2.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);
          upright2.rotation.y = 0;
          const bat2Pivot = new THREE.Group();
          bat2Pivot.name = 'batteryV1_2_pivot';
          bat2Pivot.position.set(-0.44, 0, -0.32);
          bat2Pivot.rotation.y = THREE.MathUtils.degToRad(42);
          bat2Pivot.add(upright2);
          batteryV1Group.add(bat2Pivot);

          const horiz = v1Root.clone(true);
          horiz.position.set(0, 0, 0);
          horiz.rotation.order = 'ZYX';
          horiz.rotation.set(0, Math.PI / 2, Math.PI / 2);
          const horizPivot = new THREE.Group();
          horizPivot.name = 'batteryV1_horiz_pivot';
          horizPivot.add(horiz);
          horizPivot.updateMatrixWorld(true);
          const hBox = new THREE.Box3().setFromObject(horizPivot);
          const hCenter = hBox.getCenter(new THREE.Vector3());
          horiz.position.set(-hCenter.x, -hBox.min.y, -hCenter.z);
          horizPivot.position.set(-0.3, 0, 0.06);
          horizPivot.rotation.y = THREE.MathUtils.degToRad(77);
          batteryV1Group.add(horizPivot);

          entry.v1SubParts = {
            bat1: bat1Pivot,
            bat2: bat2Pivot,
            batHoriz: horizPivot,
          };
          finalV1Root = batteryV1Group;
        } else {
          const v1Pivot = new THREE.Group();
          v1Pivot.name = `${config.id}_v1Pivot`;
          if (config.id === 'scooter') {
            v1Pivot.position.set(-0.08, 0, 0.26);
          } else if (config.id === 'swapStation') {
            v1Pivot.position.set(0, 0, 0.2);
          }
          v1Pivot.add(v1Root);
          finalV1Root = v1Pivot;
        }

        finalV1Root.userData.baseV1Scale = finalV1Root.scale.x;
        v1ScaleRoots[config.id] = finalV1Root;
        finalV1Root.visible = false;
        entry.group.add(finalV1Root);
        entry.v1Root = finalV1Root;
        morphEffect?.attachMaterials(config.id, finalV1Root, -1);
      });

      if (pendingGen1Settings) {
        applyGen1Settings(pendingGen1Settings);
      }

      lastDimId = undefined;
      lastEmissiveMix = undefined;
      lastEmissiveId = undefined;
      return true;
    })();
    return v1Promise;
  };

  return {
    entries,
    productsGroup,
    hitProxies,
    ensureV1Loaded,
    applyGen1Settings,
    withScooterUpright(fn) {
      const scooterRoot = entries.scooter?.v2Root;
      if (!scooterMixer || scooterParkActions.length === 0 || !scooterRoot) {
        return fn();
      }
      const prevTimes = scooterParkActions.map((a) => a.time);
      try {
        for (const action of scooterParkActions) {
          action.time = Math.max(0.001, action.getClip().duration);
        }
        scooterMixer.update(0);
        scooterRoot.updateMatrixWorld(true);
        return fn();
      } finally {
        for (let i = 0; i < scooterParkActions.length; i++) {
          scooterParkActions[i].time = prevTimes[i];
        }
        scooterMixer.update(0);
        scooterRoot.updateMatrixWorld(true);
      }
    },
    setActiveGeneration(gen) {
      activeGeneration = gen === '1.0' ? '1.0' : '2.0';
    },
    updateScooterPose(dt, isScooterCenterStage) {
      if (activeGeneration === '1.0' || !scooterMixer || scooterParkActions.length === 0) return false;
      const target = isScooterCenterStage ? 1 : 0;
      const prev = scooterUprightMix;
      const speed = target > prev ? 4.4 : 3.8;
      scooterUprightMix += (target - prev) * (1 - Math.exp(-speed * dt));
      if (Math.abs(scooterUprightMix - target) < 0.0008) {
        scooterUprightMix = target;
      }
      if (Math.abs(scooterUprightMix - prev) < 1e-5) {
        return false;
      }
      // Smooth S-curve scrubbing of all Blender-baked ParkToUpright clips (rig + side stand)
      const eased = scooterUprightMix * scooterUprightMix * (3 - 2 * scooterUprightMix);
      for (const action of scooterParkActions) {
        action.time = eased * Math.max(0.001, action.getClip().duration);
      }
      scooterMixer.update(0);
      return true;
    },
    updateHeadlightGlow(flare, camera, strength, spotlightMix, productId) {
      flare.w = 0;
      const anchor = activeGeneration === '1.0' && v1HeadlightAnchorObj
        ? v1HeadlightAnchorObj
        : headlightAnchorObj;
      if (!anchor) return;
      anchor.getWorldPosition(glowWorldPos);
      glowForward.copy(anchor.userData.localForward).transformDirection(anchor.matrixWorld);
      glowToCam.subVectors(camera.position, glowWorldPos).normalize();
      const facing = THREE.MathUtils.smoothstep(glowForward.dot(glowToCam), 0.30, 0.98);
      glowWorldPos.addScaledVector(glowForward, 0.035).project(camera);
      if (Math.abs(glowWorldPos.x) >= 1 || Math.abs(glowWorldPos.y) >= 1 ||
          Math.abs(glowWorldPos.z) >= 1) return;
      const stateScale =
        productId === 'scooter'
          ? THREE.MathUtils.lerp(0.58, 1.0, spotlightMix)
          : 0.58 * (1 - spotlightMix);
      flare.set(glowWorldPos.x * 0.5 + 0.5, glowWorldPos.y * 0.5 + 0.5,
        glowWorldPos.z * 0.5 + 0.5, strength * facing * stateScale);
    },
    updateBatterySlidePath() {
      const entry = entries.batteryHoriz;
      const upright = entries.battery;
      // Stage -Z faces away from the viewer. Convert the point behind the
      // upright battery to the companion's rotated local coordinate system.
      const destination = upright.group.getWorldPosition(entry.slideOffset);
      destination.z -= (upright.group.userData.size.z + entry.group.userData.size.length()) * 0.5;
      entry.group.worldToLocal(destination);
      destination.y = 0;
    },
    setBatterySlide(progress) {
      if (activeGeneration === '1.0') return;
      const entry = entries.batteryHoriz;
      const t = THREE.MathUtils.smoothstep(progress, 0, 1);
      entry.innerPivot.position.copy(entry.slideOffset).multiplyScalar(t);
      // The horizontal silhouette is wider than the hero. Dissolve its exposed
      // edges during overlap and stop drawing the whole companion before arrival.
      const opacity = 1 - THREE.MathUtils.smoothstep(t, 0.24, 0.72);
      entry.group.visible = entry.group.userData.profileVisible && opacity > 0;
      entry.slideCoverage.value = opacity;
      const useSlideMat = opacity > 0 && opacity < 1;
      if (useSlideMat) {
        for (const [baseMat, slideMat] of entry.slideMatMap) {
          if (slideMat.color && baseMat.color) slideMat.color.copy(baseMat.color);
          if (typeof baseMat.envMapIntensity === 'number') slideMat.envMapIntensity = baseMat.envMapIntensity;
          slideMat.envMap = baseMat.envMap;
        }
      }
      if (useSlideMat !== entry.usingSlideMat) {
        entry.usingSlideMat = useSlideMat;
        for (const rec of entry.horizMeshes) {
          rec.mesh.material = useSlideMat ? rec.slideMat : rec.baseMat;
        }
      }
      entry.innerPivot.userData.excludeFromAO = opacity < 1;
      entry.hitProxy.layers.set(entry.group.visible ? 2 : 3);
    },
    bindStudioEnvironment() {
      // With scene.environment alone r175 uses a single intensity for every
      // surface. Share the same filtered texture while retaining material gains.
      for (const { material } of dimRecords) {
        if (!material.isMeshStandardMaterial || material.envMap) continue;
        material.envMap = scene.environment;
        material.envMapRotation.copy(scene.environmentRotation);
      }
      const horiz = entries.batteryHoriz;
      if (horiz?.slideMatMap) {
        for (const slideMat of horiz.slideMatMap.values()) {
          if (slideMat.isMeshStandardMaterial && !slideMat.envMap) {
            slideMat.envMap = scene.environment;
            slideMat.envMapRotation.copy(scene.environmentRotation);
          }
        }
      }
    },
    setProductDimming(centerStageId, spotlightMix) {
      const mix = centerStageId ? spotlightMix : 0;
      const environmentIntensity = scene.environmentIntensity;
      if (centerStageId === lastDimId && mix === lastDimMix &&
          environmentIntensity === lastEnvironmentIntensity) return;
      lastEnvironmentIntensity = environmentIntensity;
      lastDimId = centerStageId;
      lastDimMix = mix;
      stackGain.value = THREE.MathUtils.lerp(1, 0.012, mix);
      for (const rec of dimRecords) {
        const isBatteryPair = centerStageId === 'battery' && rec.productId === 'batteryHoriz';
        const shouldDim = Boolean(centerStageId) && rec.productId !== centerStageId && !isBatteryPair;
        const dimAmount = shouldDim ? spotlightMix : 0;
        if (rec.baseColor && rec.material.color) {
          rec.material.color.copy(rec.baseColor).lerp(darkTint, dimAmount * 0.94);
        }
        if ('envMapIntensity' in rec.material) {
          rec.material.envMapIntensity = environmentIntensity * THREE.MathUtils.lerp(rec.baseEnv, 0.008, dimAmount);
        }
      }
    },
    updateEmissives(spotlightMix, spotlightProductId) {
      if (spotlightMix === lastEmissiveMix && spotlightProductId === lastEmissiveId) return;
      lastEmissiveMix = spotlightMix;
      lastEmissiveId = spotlightProductId;
      for (const rec of emissiveRecords) {
        const isActive = spotlightProductId === rec.productId;
        const factor = isActive
          ? 1.0 + spotlightMix * ((rec.spotBoost ?? 1.45) - 1.0)
          : 1.0 - spotlightMix;
        rec.material.emissiveIntensity = rec.baseIntensity * factor;
      }
    },
    dispose() {
      disposeDraco();
      batteryNormalTex?.dispose();
      for (const texture of assetTextures) texture.dispose();
      for (const fn of proceduralDisposables) fn();
      const geometries = new Set();
      const materials = new Set();
      productsGroup.traverse((obj) => {
        if (obj.isMesh) {
          if (obj.isBatchedMesh || obj.isInstancedMesh) obj.dispose();
          if (!obj.isBatchedMesh) geometries.add(obj.geometry);
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => materials.add(m));
        }
      });
      geometries.forEach(g => g?.dispose());
      materials.forEach(m => m?.dispose());
      scooterMixer?.stopAllAction();
      if (scooterMixer) scooterMixer.uncacheRoot(scooterMixer.getRoot());
    },
  };
}
