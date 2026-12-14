import * as THREE from 'three';

const PRODUCT_KEYS = ['scooter', 'swapStation', 'battery'];
const DEFAULT_CUBES_PER_PRODUCT = 90;
const DEFAULT_SPARKS_PER_PRODUCT = 54;
const MORPH_DURATION = 0.80;

const STAGGER_DELAYS = {
  battery: 0.0,
  scooter: 0.04,
  swapStation: 0.08,
};

const easeInOutExpo = (t) =>
  t <= 0
    ? 0
    : t >= 1
      ? 1
      : t < 0.5
        ? Math.pow(2, 16 * t - 8) * 0.5
        : (2 - Math.pow(2, -16 * t + 8)) * 0.5;

function createCubeSwarmMaterial() {
  return new THREE.ShaderMaterial({
    transparent: false,
    depthWrite: true,
    side: THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      varying vec3 vNormalView;
      varying vec3 vColorTint;

      void main() {
        vLocalPos = position;
        #ifdef USE_INSTANCING_COLOR
          vColorTint = instanceColor;
        #else
          vColorTint = vec3(1.0, 0.39, 0.0);
        #endif
        mat4 inst = mat4(1.0);
        #ifdef USE_INSTANCING
          inst = instanceMatrix;
        #endif
        vec4 mvPos = modelViewMatrix * inst * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * mat3(inst) * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      varying vec3 vLocalPos;
      varying vec3 vNormalView;
      varying vec3 vColorTint;

      void main() {
        // Sharp neon Ra.One voxel borders around a dark metallic obsidian cube core
        vec3 ap = abs(vLocalPos);
        // Edge thickness on a unit cube [-0.5, 0.5]
        float d1 = max(abs(ap.x - 0.5) < 0.001 ? max(ap.y, ap.z) : 0.0, 0.0);
        float d2 = max(abs(ap.y - 0.5) < 0.001 ? max(ap.x, ap.z) : 0.0, 0.0);
        float d3 = max(abs(ap.z - 0.5) < 0.001 ? max(ap.x, ap.y) : 0.0, 0.0);
        float faceEdge = max(d1, max(d2, d3));
        float border = smoothstep(0.34, 0.44, faceEdge);

        float spec = pow(clamp(abs(vNormalView.z), 0.0, 1.0), 3.0);
        vec3 core = vec3(0.06, 0.068, 0.08) + vec3(0.08, 0.085, 0.095) * spec;
        vec3 col = mix(core, vColorTint * 2.2 * uIntensity, border);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

function createSparkSwarmMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      uIntensity: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      varying vec3 vColorTint;

      void main() {
        vLocalPos = position;
        #ifdef USE_INSTANCING_COLOR
          vColorTint = instanceColor;
        #else
          vColorTint = vec3(1.0, 0.56, 0.14);
        #endif
        mat4 inst = mat4(1.0);
        #ifdef USE_INSTANCING
          inst = instanceMatrix;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * inst * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;
      varying vec3 vLocalPos;
      varying vec3 vColorTint;

      void main() {
        float axial = 1.0 - smoothstep(0.05, 0.5, abs(vLocalPos.y));
        float radial = 1.0 - smoothstep(0.0, 0.5, max(abs(vLocalPos.x), abs(vLocalPos.z)));
        float glow = axial * (0.4 + 0.6 * radial);
        if (glow <= 0.004) discard;
        gl_FragColor = vec4(vColorTint * (1.85 * uIntensity), glow * 0.92);
      }
    `,
  });
}

function makeProductUniforms(voxelSize) {
  return {
    uMorphCut: { value: 0 },
    uMorphTime: { value: 0 },
    uMorphVoxel: { value: voxelSize },
  };
}

export class GenerationMorphEffect {
  constructor(scene, models, quality = {}) {
    this.scene = scene;
    this.models = models;
    this._cubesPerProduct = quality.morphCubesPerProduct ?? DEFAULT_CUBES_PER_PRODUCT;
    this._sparksPerProduct = quality.morphSparksPerProduct ?? DEFAULT_SPARKS_PER_PRODUCT;
    this._cubeScaleBoost = quality.morphCubeScaleBoost ?? 1.0;

    this.productUniforms = {
      scooter: makeProductUniforms(0.055),
      swapStation: makeProductUniforms(0.068),
      battery: makeProductUniforms(0.036),
      batteryHoriz: makeProductUniforms(0.036),
    };

    this._registeredRoots = new WeakSet();
    this._morphMaterialMap = new Map();
    this._morphClones = new Set();
    this._morphSwaps = [];
    this._meshMorphMaterial = new WeakMap();
    this._morphMaterialsBound = false;
    this._restCompilePromise = null;
    this._disposed = false;
    this._rootMeshes = new WeakMap();
    this._cubeSeeds = [];
    this._sparkSeeds = [];
    this._buildCubeSwarm();
    this._buildSparkSwarm();

    this.active = false;
    this.elapsed = 0;
    this.progress = 0;
    this.fromGen = '2.0';
    this.targetGen = '2.0';
    this.glitchStrength = 0;
    this.shadowsJustChanged = false;
    this.frameCount = 0;
    this._onComplete = null;
    this._centerStageMode = false;
    this._centerActiveId = null;

    this._dummy = new THREE.Object3D();
    this._sparkDummy = new THREE.Object3D();
    this._sparkDummy.rotation.order = 'YXZ';
    this._worldCenter = new THREE.Vector3();
    this._productState = {
      scooter: { valid: false, wx: 0, wz: 0, halfX: 0.4, halfZ: 0.4, sc: 1, cutY: 0, activeEnv: 0 },
      swapStation: { valid: false, wx: 0, wz: 0, halfX: 0.4, halfZ: 0.4, sc: 1, cutY: 0, activeEnv: 0 },
      battery: { valid: false, wx: 0, wz: 0, halfX: 0.4, halfZ: 0.4, sc: 1, cutY: 0, activeEnv: 0 },
    };

    // Attach morph hooks to existing 2.0 hardware roots
    for (const id of ['scooter', 'swapStation', 'battery', 'batteryHoriz']) {
      const entry = models.entries[id];
      if (entry?.v2Root) {
        this.attachMaterials(id, entry.v2Root, 1);
      }
    }
  }

  _buildCubeSwarm() {
    const cubesPerProduct = this._cubesPerProduct;
    const totalCubes = PRODUCT_KEYS.length * cubesPerProduct;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    this._cubeMat = createCubeSwarmMaterial();
    this.cubesMesh = new THREE.InstancedMesh(geo, this._cubeMat, totalCubes);
    this.cubesMesh.name = 'GenerationMorphCubes';
    this.cubesMesh.frustumCulled = false;
    this.cubesMesh.castShadow = false;
    this.cubesMesh.receiveShadow = false;
    this.cubesMesh.visible = false;
    this.cubesMesh.userData.excludeFromAO = true;

    const orangePrimary = new THREE.Color(0xff6300);
    const orangeWarm = new THREE.Color(0xff7e26);
    const greyMid = new THREE.Color(0x9ea6b2);
    const greyLight = new THREE.Color(0xd2d7e0);
    const greyDark = new THREE.Color(0x525a66);

    let seed = 1337;
    const nextRand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let pIdx = 0; pIdx < PRODUCT_KEYS.length; pIdx++) {
      const productId = PRODUCT_KEYS[pIdx];
      for (let i = 0; i < cubesPerProduct; i++) {
        const idx = pIdx * cubesPerProduct + i;
        const rColor = nextRand();
        const c =
          rColor < 0.34
            ? orangePrimary
            : rColor < 0.54
              ? orangeWarm
              : rColor < 0.74
                ? greyMid
                : rColor < 0.90
                  ? greyLight
                  : greyDark;
        this.cubesMesh.setColorAt(idx, c);
        this._cubeSeeds.push({
          productId,
          color: c.clone(),
          rx: nextRand() * 2 - 1,
          rz: nextRand() * 2 - 1,
          ryJitter: (nextRand() - 0.5) * 0.24,
          phase: nextRand() * Math.PI * 2,
          spinX: (nextRand() - 0.5) * 8.0,
          spinY: (nextRand() - 0.5) * 9.0,
          scale: (0.032 + nextRand() * 0.048) * this._cubeScaleBoost,
          burst: 0.14 + nextRand() * 0.34,
        });
      }
    }
    if (this.cubesMesh.instanceColor) {
      this.cubesMesh.instanceColor.needsUpdate = true;
    }
    this.scene.add(this.cubesMesh);
  }

  _buildSparkSwarm() {
    const sparksPerProduct = this._sparksPerProduct;
    const totalSparks = PRODUCT_KEYS.length * sparksPerProduct;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    this._sparkMat = createSparkSwarmMaterial();
    this.sparksMesh = new THREE.InstancedMesh(geo, this._sparkMat, totalSparks);
    this.sparksMesh.name = 'GenerationMorphSparks';
    this.sparksMesh.frustumCulled = false;
    this.sparksMesh.castShadow = false;
    this.sparksMesh.receiveShadow = false;
    this.sparksMesh.visible = false;
    this.sparksMesh.userData.excludeFromAO = true;

    const amberHot = new THREE.Color(0xff9c33);
    const amberDeep = new THREE.Color(0xff6300);
    const silverBright = new THREE.Color(0xdce4f0);
    const silverCool = new THREE.Color(0xa6b3c6);

    let seed = 4242;
    const nextRand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let pIdx = 0; pIdx < PRODUCT_KEYS.length; pIdx++) {
      const productId = PRODUCT_KEYS[pIdx];
      for (let i = 0; i < sparksPerProduct; i++) {
        const idx = pIdx * sparksPerProduct + i;
        const rCol = nextRand();
        const c =
          rCol < 0.38
            ? amberHot
            : rCol < 0.66
              ? amberDeep
              : rCol < 0.86
                ? silverBright
                : silverCool;
        this.sparksMesh.setColorAt(idx, c);

        const angle = nextRand() * Math.PI * 2;
        const dirX = Math.cos(angle);
        const dirZ = Math.sin(angle);
        this._sparkSeeds.push({
          productId,
          color: c.clone(),
          dirX,
          dirZ,
          yaw: Math.atan2(dirX, dirZ),
          shearTilt: 0.42 + nextRand() * 0.56,
          baseRadius: 0.72 + nextRand() * 0.42,
          outwardDrift: 0.34 + nextRand() * 0.52,
          yStart: (nextRand() - 0.5) * 0.14,
          upwardRise: 0.22 + nextRand() * 0.38,
          phase: nextRand(),
          cycleRate: 1.7 + nextRand() * 1.4,
          thick: (0.0055 + nextRand() * 0.005) * this._cubeScaleBoost,
          len: 0.075 + nextRand() * 0.11,
        });
      }
    }
    if (this.sparksMesh.instanceColor) {
      this.sparksMesh.instanceColor.needsUpdate = true;
    }
    this.scene.add(this.sparksMesh);
  }

  _getOrCreateMorphMaterial(baseMat, productId, roleTag, roleValue, baseU) {
    const cacheKey = `${baseMat.uuid}|${productId}|${roleTag}`;
    const existing = this._morphMaterialMap.get(cacheKey);
    if (existing) return existing.morphMat;

    const morphMat = baseMat.clone();
    const prevCompile = baseMat.onBeforeCompile;
    const prevCacheKey = baseMat.customProgramCacheKey;

    morphMat.customProgramCacheKey = () => {
      const prev = typeof prevCacheKey === 'function' ? prevCacheKey.call(morphMat) : '';
      return `${prev}|genmorph`;
    };

    morphMat.onBeforeCompile = (shader, renderer) => {
      if (typeof prevCompile === 'function') {
        prevCompile.call(morphMat, shader, renderer);
      }

      shader.uniforms.uMorphCut = baseU.uMorphCut;
      shader.uniforms.uMorphTime = baseU.uMorphTime;
      shader.uniforms.uMorphVoxel = baseU.uMorphVoxel;
      shader.uniforms.uMorphRole = { value: roleValue };

      shader.vertexShader =
        `varying vec3 vMorphWorldPos;\nuniform float uMorphCut;\nuniform float uMorphTime;\nuniform float uMorphVoxel;\n` +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          vec4 morphW4 = vec4( transformed, 1.0 );
          #ifdef USE_BATCHING
            morphW4 = batchingMatrix * morphW4;
          #endif
          #ifdef USE_INSTANCING
            morphW4 = instanceMatrix * morphW4;
          #endif
          morphW4 = modelMatrix * morphW4;
          vMorphWorldPos = morphW4.xyz;
          float mBandDist = abs(vMorphWorldPos.y - uMorphCut);
          if (mBandDist < 0.24) {
            float mEnv = 1.0 - mBandDist / 0.24;
            float mSlice = floor(vMorphWorldPos.y / max(0.01, uMorphVoxel));
            float mTick = floor(uMorphTime * 24.0);
            float mjx = fract(sin(mSlice * 127.1 + mTick * 31.7) * 43758.5453) - 0.5;
            float mjz = fract(sin(mSlice * 269.5 + mTick * 17.3) * 43758.5453) - 0.5;
            if (abs(mjx) > 0.24) {
              vec3 mGlitch = vec3(sign(mjx), 0.0, sign(mjz) * 0.65) * (mEnv * 0.045);
              mvPosition.xyz += (viewMatrix * vec4(mGlitch, 0.0)).xyz;
              gl_Position = projectionMatrix * mvPosition;
            }
          }`,
        );

      shader.fragmentShader =
        `varying vec3 vMorphWorldPos;\nuniform float uMorphCut;\nuniform float uMorphRole;\nuniform float uMorphVoxel;\n` +
        shader.fragmentShader
          .replace(
            '#include <alphatest_fragment>',
            `#include <alphatest_fragment>
            float morphEdgeEnergy = 0.0;
            float morphEdgeHue = 0.0;
            vec3 mCell = floor(vMorphWorldPos / max(0.01, uMorphVoxel));
            float mHash = fract(sin(dot(mCell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
            float mSigned = (uMorphCut - (vMorphWorldPos.y + (mHash - 0.5) * 0.26)) * uMorphRole;
            if (mSigned < 0.0) discard;
            if (mSigned < 0.16) {
              float mBand = 1.0 - mSigned / 0.16;
              vec3 mFrac = abs(fract(vMorphWorldPos / max(0.01, uMorphVoxel)) - 0.5);
              float mEdge = max(step(0.41, max(mFrac.x, mFrac.y)), step(0.41, mFrac.z));
              morphEdgeEnergy = mBand * (0.35 + 1.85 * mEdge);
              morphEdgeHue = mHash;
            }`,
          )
          .replace(
            '#include <opaque_fragment>',
            `if (morphEdgeEnergy > 0.001) {
              vec3 cyberGlow = mix(vec3(1.0, 0.39, 0.0), vec3(0.76, 0.80, 0.86), step(0.52, morphEdgeHue));
              outgoingLight += cyberGlow * (morphEdgeEnergy * 1.45);
            }
            #include <opaque_fragment>`,
          );
    };
    morphMat.needsUpdate = true;

    this._morphMaterialMap.set(cacheKey, { baseMat, morphMat });
    this._morphClones.add(morphMat);
    return morphMat;
  }

  attachMaterials(productId, rootObj, role) {
    const baseU = this.productUniforms[productId];
    if (!baseU || !rootObj || this._registeredRoots.has(rootObj)) return;
    this._registeredRoots.add(rootObj);

    const roleValue = role >= 0 ? 1 : -1;
    const roleTag = role >= 0 ? 'v2' : 'v1';

    rootObj.traverse((obj) => {
      if (!obj.isMesh || obj.userData?.isHitProxy || obj.userData?.isDigitalOverlay) return;
      if (Array.isArray(obj.material)) {
        const baseMaterials = obj.material;
        const morphMaterials = baseMaterials.map((mat) =>
          mat ? this._getOrCreateMorphMaterial(mat, productId, roleTag, roleValue, baseU) : mat,
        );
        this._morphSwaps.push({ mesh: obj, baseMaterial: baseMaterials, morphMaterial: morphMaterials });
        this._meshMorphMaterial.set(obj, morphMaterials);
      } else if (obj.material) {
        const baseMat = obj.material;
        const morphMat = this._getOrCreateMorphMaterial(baseMat, productId, roleTag, roleValue, baseU);
        this._morphSwaps.push({ mesh: obj, baseMaterial: baseMat, morphMaterial: morphMat });
        this._meshMorphMaterial.set(obj, morphMat);
      }
    });
  }

  _syncMorphMaterialProps() {
    for (const { baseMat, morphMat } of this._morphMaterialMap.values()) {
      if (morphMat.color && baseMat.color) morphMat.color.copy(baseMat.color);
      if (typeof baseMat.roughness === 'number') morphMat.roughness = baseMat.roughness;
      if (typeof baseMat.metalness === 'number') morphMat.metalness = baseMat.metalness;
      if (morphMat.normalScale && baseMat.normalScale) morphMat.normalScale.copy(baseMat.normalScale);
      if (morphMat.clearcoatNormalScale && baseMat.clearcoatNormalScale) {
        morphMat.clearcoatNormalScale.copy(baseMat.clearcoatNormalScale);
      }
      if (typeof baseMat.envMapIntensity === 'number') morphMat.envMapIntensity = baseMat.envMapIntensity;
      if (typeof baseMat.emissiveIntensity === 'number') morphMat.emissiveIntensity = baseMat.emissiveIntensity;
      morphMat.envMap = baseMat.envMap;
      if (morphMat.envMapRotation && baseMat.envMapRotation) {
        morphMat.envMapRotation.copy(baseMat.envMapRotation);
      }
    }
  }

  _syncAndApplyMorphMaterials(useMorph) {
    if (useMorph) {
      this._syncMorphMaterialProps();
    }
    if (this._morphMaterialsBound === useMorph) return;
    this._morphMaterialsBound = useMorph;
    for (let i = 0; i < this._morphSwaps.length; i++) {
      const rec = this._morphSwaps[i];
      rec.mesh.material = useMorph ? rec.morphMaterial : rec.baseMaterial;
    }
  }

  _collectUniqueMaterialMeshes(roots, useMorphMaterial = false) {
    const seen = new Set();
    const result = [];
    for (let r = 0; r < roots.length; r++) {
      const root = roots[r];
      if (!root) continue;
      root.traverse((obj) => {
        if (!obj.isMesh || obj.userData?.isHitProxy || obj.userData?.isDigitalOverlay) return;
        const mat = useMorphMaterial ? (this._meshMorphMaterial.get(obj) || obj.material) : obj.material;
        if (!mat) return;
        const typeFlags = `${obj.isBatchedMesh ? 'b' : ''}${obj.isInstancedMesh ? 'i' : ''}${obj.isSkinnedMesh ? 's' : ''}`;
        let hasUnseen = false;
        if (Array.isArray(mat)) {
          for (let i = 0; i < mat.length; i++) {
            const m = mat[i];
            if (!m) continue;
            const key = `${m.uuid}|${typeFlags}`;
            if (!seen.has(key)) {
              seen.add(key);
              hasUnseen = true;
            }
          }
        } else {
          const key = `${mat.uuid}|${typeFlags}`;
          if (!seen.has(key)) {
            seen.add(key);
            hasUnseen = true;
          }
        }
        if (hasUnseen) {
          result.push({ mesh: obj, material: useMorphMaterial ? mat : null });
        }
      });
    }
    return result;
  }

  _compileMeshSyncSafe(renderer, camera, scene, mesh, overrideMaterial = null, receiveShadowOverride = null) {
    const prevVis = mesh.visible;
    const prevMat = mesh.material;
    const prevReceiveShadow = mesh.receiveShadow;
    mesh.visible = true;
    if (overrideMaterial !== null) {
      mesh.material = overrideMaterial;
    }
    if (receiveShadowOverride !== null) {
      mesh.receiveShadow = receiveShadowOverride;
    }
    const p = renderer.compileAsync(mesh, camera, scene);
    mesh.visible = prevVis;
    mesh.material = prevMat;
    mesh.receiveShadow = prevReceiveShadow;
    return p;
  }

  async compileMorphMaterials(renderer, camera, scene, v1Roots = [], v2Roots = [], { isUrgent = () => true } = {}) {
    if (this._disposed) return [];
    const yieldFrame = () => new Promise((resolve) => setTimeout(resolve, 0));

    // Phase 1 (morph-critical): cubes/sparks particles + deduplicated morph shaders across V1 and V2
    // Match _setAllReceiveShadow(false) from startTransition() so Three.js WebGLPrograms cache keys hit
    this._syncMorphMaterialProps();
    const morphJobs = [];
    if (this.cubesMesh) morphJobs.push({ mesh: this.cubesMesh, material: null, receiveShadow: null });
    if (this.sparksMesh) morphJobs.push({ mesh: this.sparksMesh, material: null, receiveShadow: null });
    const uniqueMorphMeshes = this._collectUniqueMaterialMeshes([...v1Roots, ...v2Roots], true);
    for (let i = 0; i < uniqueMorphMeshes.length; i++) {
      morphJobs.push({ ...uniqueMorphMeshes[i], receiveShadow: false });
    }

    const phase1Pending = [];
    for (let i = 0; i < morphJobs.length; i++) {
      if (this._disposed) return phase1Pending;
      const { mesh, material, receiveShadow } = morphJobs[i];
      phase1Pending.push(this._compileMeshSyncSafe(renderer, camera, scene, mesh, material, receiveShadow));
      if (!isUrgent() && i + 1 < morphJobs.length) {
        await yieldFrame();
      }
    }
    await Promise.all(phase1Pending);
    if (this._disposed) return [];

    // Phase 2 (non-blocking background): deduplicated V1 resting PBR shaders (yield per material)
    if (!this._restCompilePromise) {
      const uniqueRestMeshes = this._collectUniqueMaterialMeshes(v1Roots, false);
      this._restCompilePromise = (async () => {
        const restPending = [];
        for (let i = 0; i < uniqueRestMeshes.length; i++) {
          if (this._disposed) return;
          restPending.push(
            this._compileMeshSyncSafe(renderer, camera, scene, uniqueRestMeshes[i].mesh, null, null),
          );
          if (i + 1 < uniqueRestMeshes.length) {
            await yieldFrame();
          }
        }
        await Promise.all(restPending);
      })().catch(() => {});
    }

    return phase1Pending;
  }

  get isActive() {
    return this.active;
  }

  _setRootAOExcluded(excluded) {
    for (const id of PRODUCT_KEYS) {
      const entry = this.models.entries[id];
      if (!entry) continue;
      if (entry.v2Root) entry.v2Root.userData.excludeFromAO = excluded;
      if (entry.v1Root) entry.v1Root.userData.excludeFromAO = excluded;
    }
    const horizRoot = this.models.entries.batteryHoriz?.v2Root;
    if (horizRoot) horizRoot.userData.excludeFromAO = excluded;
  }

  _getRootMeshes(root) {
    if (!root) return [];
    let meshes = this._rootMeshes.get(root);
    if (!meshes) {
      meshes = [];
      root.traverse((obj) => {
        if (obj.isMesh && !obj.userData?.isHitProxy && !obj.userData?.isDigitalOverlay) {
          meshes.push(obj);
        }
      });
      this._rootMeshes.set(root, meshes);
    }
    return meshes;
  }

  _setRootCastShadow(root, enabled) {
    const meshes = this._getRootMeshes(root);
    for (let i = 0; i < meshes.length; i++) {
      const obj = meshes[i];
      if (obj.userData._origCastShadow === undefined) {
        obj.userData._origCastShadow = obj.castShadow;
      }
      obj.castShadow = enabled ? obj.userData._origCastShadow : false;
    }
  }

  _setRootReceiveShadow(root, enabled) {
    const meshes = this._getRootMeshes(root);
    for (let i = 0; i < meshes.length; i++) {
      const obj = meshes[i];
      if (obj.userData._origReceiveShadow === undefined) {
        obj.userData._origReceiveShadow = obj.receiveShadow;
      }
      obj.receiveShadow = enabled ? obj.userData._origReceiveShadow : false;
    }
  }

  _setAllReceiveShadow(enabled) {
    for (const id of PRODUCT_KEYS) {
      const entry = this.models.entries[id];
      if (!entry) continue;
      this._setRootReceiveShadow(entry.v2Root, enabled);
      this._setRootReceiveShadow(entry.v1Root, enabled);
    }
    this._setRootReceiveShadow(this.models.entries.batteryHoriz?.v2Root, enabled);
  }

  _applyGenerationShadows(activeGen) {
    const showV2 = activeGen === '2.0';
    for (const id of PRODUCT_KEYS) {
      const entry = this.models.entries[id];
      if (!entry) continue;
      this._setRootCastShadow(entry.v2Root, showV2);
      this._setRootCastShadow(entry.v1Root, !showV2);
    }
    this._setRootCastShadow(this.models.entries.batteryHoriz?.v2Root, showV2);
  }

  _syncBatteryHorizDuringMorph() {
    const horizEntry = this.models.entries.batteryHoriz;
    if (!horizEntry?.group || !horizEntry.v2Root) return;
    const showInCenter = !(this._centerStageMode && this._centerActiveId === 'battery');
    const shouldShow = Boolean(horizEntry.group.userData.profileVisible) && showInCenter;
    horizEntry.group.visible = shouldShow;
    horizEntry.v2Root.visible = shouldShow;
  }

  startTransition(fromGen, targetGen, { isCenterStage = false, activeId = null, onComplete = null } = {}) {
    if (this.active) {
      if (targetGen === this.targetGen) {
        this._onComplete = onComplete;
        this._centerStageMode = Boolean(isCenterStage);
        this._centerActiveId = activeId;
        return;
      }
      this.reverseTransition(targetGen, { isCenterStage, activeId, onComplete });
      return;
    }

    this.fromGen = fromGen;
    this.targetGen = targetGen;
    this.elapsed = 0;
    this.progress = 0;
    this.active = true;
    this._shadowSwapped = false;
    this.shadowsJustChanged = false;
    this.frameCount = 0;
    this.glitchStrength = 0;
    this._onComplete = onComplete;
    this._centerStageMode = Boolean(isCenterStage);
    this._centerActiveId = activeId;

    // Ensure both generations are visible during the voxel sweep
    for (const id of PRODUCT_KEYS) {
      const entry = this.models.entries[id];
      if (!entry) continue;
      if (entry.v2Root) entry.v2Root.visible = true;
      if (entry.v1Root) entry.v1Root.visible = true;
    }
    this._syncBatteryHorizDuringMorph();
    this._syncAndApplyMorphMaterials(true);
    this._setRootAOExcluded(true);
    this._setAllReceiveShadow(false);
    this._applyGenerationShadows(fromGen);

    for (const key of Object.keys(this.productUniforms)) {
      this.productUniforms[key].uMorphTime.value = 0;
    }
    this.cubesMesh.visible = true;
    this.sparksMesh.visible = true;
    this.update(0);
  }

  reverseTransition(nextTargetGen, { isCenterStage = false, activeId = null, onComplete = null } = {}) {
    if (!this.active) {
      this.startTransition(this.targetGen, nextTargetGen, { isCenterStage, activeId, onComplete });
      return;
    }
    if (nextTargetGen === this.targetGen) {
      this._onComplete = onComplete;
      return;
    }

    this._centerStageMode = Boolean(isCenterStage);
    this._centerActiveId = activeId;
    this.fromGen = this.targetGen;
    this.targetGen = nextTargetGen;
    const maxDelay = this._centerStageMode ? 0 : 0.08;
    const totalDuration = MORPH_DURATION + maxDelay;
    this.progress = THREE.MathUtils.clamp(1 - this.progress, 0, 1);
    this.elapsed = this.progress * totalDuration;
    this._shadowSwapped = this.progress >= 0.48;
    this.shadowsJustChanged = true;
    this._applyGenerationShadows(this._shadowSwapped ? this.targetGen : this.fromGen);
    this._syncBatteryHorizDuringMorph();
    this._onComplete = onComplete;
    this.update(0);
  }

  update(dt, opts) {
    this.shadowsJustChanged = false;
    if (!this.active) {
      this.glitchStrength = 0;
      return false;
    }

    this.frameCount += 1;
    this.elapsed += dt;
    if (opts) {
      if (opts.isCenterStage !== undefined) this._centerStageMode = Boolean(opts.isCenterStage);
      if (opts.activeId !== undefined) this._centerActiveId = opts.activeId;
    }

    const upgradingTo2 = this.targetGen === '2.0';
    const maxDelay = this._centerStageMode ? 0 : 0.08;
    const totalDuration = MORPH_DURATION + maxDelay;
    this.progress = Math.min(1, this.elapsed / totalDuration);

    // Subtle mid-morph chromatic glitch pulse
    const env = Math.sin(this.progress * Math.PI);
    this.glitchStrength = Math.pow(env, 1.4) * (0.45 + 0.25 * Math.sin(this.elapsed * 38.0));

    for (let i = 0; i < PRODUCT_KEYS.length; i++) {
      const id = PRODUCT_KEYS[i];
      const entry = this.models.entries[id];
      const u = this.productUniforms[id];
      const ps = this._productState[id];
      if (!entry || !u) {
        if (ps) ps.valid = false;
        continue;
      }

      const delay = this._centerStageMode ? 0 : (STAGGER_DELAYS[id] ?? 0);
      const localT = THREE.MathUtils.clamp((this.elapsed - delay) / MORPH_DURATION, 0, 1);
      const eased = easeInOutExpo(localT);

      entry.group.getWorldPosition(this._worldCenter);
      const sz = entry.group.userData.size;
      const sc = entry.group.scale.x;
      const sizeY = (sz?.y ?? entry.config.targetHeight) * entry.group.scale.y;
      const minY = this._worldCenter.y - 0.25;
      const maxY = this._worldCenter.y + sizeY + 0.25;

      // 2.0 -> 1.0 sweeps top-to-bottom; 1.0 -> 2.0 sweeps bottom-to-top
      const cutY = upgradingTo2
        ? THREE.MathUtils.lerp(minY, maxY, eased)
        : THREE.MathUtils.lerp(maxY, minY, eased);
      u.uMorphCut.value = cutY;
      u.uMorphTime.value = this.elapsed;

      if (id === 'battery') {
        this.productUniforms.batteryHoriz.uMorphCut.value = cutY;
        this.productUniforms.batteryHoriz.uMorphTime.value = this.elapsed;
      }

      ps.valid = true;
      ps.wx = this._worldCenter.x;
      ps.wz = this._worldCenter.z;
      ps.sc = sc;
      ps.halfX = (sz ? sz.x * 0.5 : 0.4) * sc;
      ps.halfZ = (sz ? sz.z * 0.5 : 0.4) * sc;
      ps.cutY = cutY;
      ps.activeEnv = Math.sin(localT * Math.PI);
    }

    // Compact active 3D cyber cube swarm along active sweep bands (draws only active instances)
    const dummy = this._dummy;
    const seeds = this._cubeSeeds;
    let activeCubes = 0;
    for (let i = 0; i < seeds.length; i++) {
      const seed = seeds[i];
      const ps = this._productState[seed.productId];
      if (!ps || !ps.valid || ps.activeEnv <= 0.02) continue;

      const activeEnv = ps.activeEnv;
      const glitchJolt = Math.sin(this.elapsed * 26.0 + seed.phase) * 0.045 * activeEnv;
      const spread = 1.0 + seed.burst * activeEnv;

      dummy.position.set(
        ps.wx + seed.rx * ps.halfX * spread + glitchJolt,
        Math.max(0.02, ps.cutY + seed.ryJitter * activeEnv),
        ps.wz + seed.rz * ps.halfZ * spread,
      );
      dummy.rotation.set(
        seed.phase + this.elapsed * seed.spinX,
        seed.phase * 1.3 + this.elapsed * seed.spinY,
        0,
      );
      const cubeScale = seed.scale * ps.sc * (0.4 + 0.9 * activeEnv);
      dummy.scale.setScalar(cubeScale);
      dummy.updateMatrix();
      this.cubesMesh.setMatrixAt(activeCubes, dummy.matrix);
      this.cubesMesh.setColorAt(activeCubes, seed.color);
      activeCubes++;
    }
    this.cubesMesh.count = activeCubes;
    if (activeCubes > 0) {
      this.cubesMesh.instanceMatrix.needsUpdate = true;
      if (this.cubesMesh.instanceColor) this.cubesMesh.instanceColor.needsUpdate = true;
    }
    this._cubeMat.uniforms.uTime.value = this.elapsed;

    // Compact trailing glowing micro-sparks shearing outward/upward from active sweep bands
    const sparkDummy = this._sparkDummy;
    const sparkSeeds = this._sparkSeeds;
    let activeSparks = 0;
    for (let i = 0; i < sparkSeeds.length; i++) {
      const s = sparkSeeds[i];
      const ps = this._productState[s.productId];
      if (!ps || !ps.valid || ps.activeEnv <= 0.02) continue;

      const activeEnv = ps.activeEnv;
      const cycle = (this.elapsed * s.cycleRate + s.phase) % 1.0;
      const streakFade = Math.sin(cycle * Math.PI) * activeEnv;
      const rScale = s.baseRadius + cycle * s.outwardDrift * activeEnv;

      sparkDummy.position.set(
        ps.wx + s.dirX * ps.halfX * rScale,
        Math.max(0.02, ps.cutY + s.yStart + cycle * s.upwardRise),
        ps.wz + s.dirZ * ps.halfZ * rScale,
      );
      sparkDummy.rotation.set(s.shearTilt, s.yaw, 0);
      const thick = s.thick * ps.sc * streakFade;
      const len = s.len * ps.sc * (0.45 + 0.85 * streakFade);
      sparkDummy.scale.set(thick, len, thick);
      sparkDummy.updateMatrix();
      this.sparksMesh.setMatrixAt(activeSparks, sparkDummy.matrix);
      this.sparksMesh.setColorAt(activeSparks, s.color);
      activeSparks++;
    }
    this.sparksMesh.count = activeSparks;
    if (activeSparks > 0) {
      this.sparksMesh.instanceMatrix.needsUpdate = true;
      if (this.sparksMesh.instanceColor) this.sparksMesh.instanceColor.needsUpdate = true;
    }

    if (this.progress >= 0.48 && !this._shadowSwapped) {
      this._shadowSwapped = true;
      this.shadowsJustChanged = true;
      this._applyGenerationShadows(this.targetGen);
    }

    if (this.progress >= 1) {
      this._finishTransition();
    }
    return true;
  }

  _finishTransition() {
    this.active = false;
    this.glitchStrength = 0;
    this.cubesMesh.visible = false;
    this.sparksMesh.visible = false;

    const showV2 = this.targetGen === '2.0';
    for (const id of PRODUCT_KEYS) {
      const entry = this.models.entries[id];
      if (!entry) continue;
      if (entry.v2Root) entry.v2Root.visible = showV2;
      if (entry.v1Root) entry.v1Root.visible = !showV2;
      this._setRootCastShadow(entry.v2Root, true);
      this._setRootCastShadow(entry.v1Root, true);
    }
    const horizEntry = this.models.entries.batteryHoriz;
    if (horizEntry?.group) {
      const visibleV2 = showV2 && Boolean(horizEntry.group.userData.profileVisible) &&
        !(this._centerStageMode && this._centerActiveId === 'battery');
      horizEntry.group.visible = visibleV2;
      if (horizEntry.v2Root) horizEntry.v2Root.visible = showV2;
      if (horizEntry.hitProxy) horizEntry.hitProxy.layers.set(visibleV2 ? 2 : 3);
      this._setRootCastShadow(horizEntry.v2Root, true);
    }
    this._setAllReceiveShadow(true);
    this._setRootAOExcluded(false);
    this._syncAndApplyMorphMaterials(false);

    const cb = this._onComplete;
    this._onComplete = null;
    cb?.(this.targetGen);
  }

  dispose() {
    this._disposed = true;
    this._syncAndApplyMorphMaterials(false);
    for (const mat of this._morphClones) {
      mat.dispose();
    }
    this._morphClones.clear();
    this._morphMaterialMap.clear();
    this._morphSwaps.length = 0;
    this.scene.remove(this.cubesMesh);
    this.cubesMesh.geometry.dispose();
    this._cubeMat.dispose();
    this.scene.remove(this.sparksMesh);
    this.sparksMesh.geometry.dispose();
    this._sparkMat.dispose();
  }
}
