import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

function createPlinthMicroRoughnessTexture() {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  let seed = 1337;
  for (let y = 0; y < size; y++) {
    const v = y / (size - 1);
    // LatheGeometry maps v in [0.8, 1.0] across the top disc (outer rim -> center);
    // subtle concentric micro-rings + gentle radial polish falloff add tactile sheen.
    const radialNorm = THREE.MathUtils.clamp((1.0 - v) / 0.2, 0, 1);
    const ringBand = Math.sin(v * Math.PI * 36.0) * 0.03 + Math.sin(v * Math.PI * 112.0) * 0.015;
    const radialBias = 0.94 - radialNorm * 0.05 + ringBand;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      seed = (seed * 16807) % 2147483647;
      const grain = (seed / 2147483647 - 0.5) * 0.085;
      const circumWave = Math.sin(u * Math.PI * 2.0 * 4.0 + v * 10.0) * 0.012;
      const val = Math.round(THREE.MathUtils.clamp(radialBias + grain + circumWave, 0.72, 1.0) * 255);
      const idx = (y * size + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(6, 1);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createNoisePattern(ctx) {
  const tileSize = 128;
  const tile = document.createElement('canvas');
  tile.width = tileSize;
  tile.height = tileSize;
  const tCtx = tile.getContext('2d');
  const imgData = tCtx.createImageData(tileSize, tileSize);
  const data = imgData.data;
  let seed = 4242;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const val = (seed / 2147483647) > 0.5 ? 255 : 0;
    data[i] = val;
    data[i + 1] = val;
    data[i + 2] = val;
    data[i + 3] = 5;
  }
  tCtx.putImageData(imgData, 0, 0);
  return ctx.createPattern(tile, 'repeat');
}

function createArchitecturalWallTexture() {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Subtle sunlit-left to cool-right architectural GI falloff
  const horizGrad = ctx.createLinearGradient(0, 0, w, 0);
  horizGrad.addColorStop(0.0, '#d2d6dd');
  horizGrad.addColorStop(0.43, '#f8f3ee');
  horizGrad.addColorStop(1.0, '#acb6c4');
  ctx.fillStyle = horizGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle top ceiling falloff and baseboard floor-contact AO along bottom
  const vertGrad = ctx.createLinearGradient(0, 0, 0, h);
  vertGrad.addColorStop(0.0, 'rgba(210, 216, 226, 0.24)');
  vertGrad.addColorStop(0.24, 'rgba(255, 255, 255, 0.0)');
  vertGrad.addColorStop(0.84, 'rgba(255, 255, 255, 0.0)');
  vertGrad.addColorStop(1.0, 'rgba(180, 188, 200, 0.34)');
  ctx.fillStyle = vertGrad;
  ctx.fillRect(0, 0, w, h);

  // Ultra-fine tiled plaster micro-grain without blocking startup with a 1M-pixel CPU loop
  const noisePattern = createNoisePattern(ctx);
  if (noisePattern) {
    ctx.fillStyle = noisePattern;
    ctx.fillRect(0, 0, w, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// A studio cyclorama bends the rear wall into the floor. Analytic normals
// keep the broad lighting gradient continuous across the bend.
function createSweep(width) {
  const segments = 24;
  const radius = 4;
  const geometry = new THREE.PlaneGeometry(width, 1, 1, segments + 1);
  const { position, normal, uv } = geometry.attributes;
  const colors = new Float32Array(position.count * 4).fill(1);
  for (let row = 0; row <= segments + 1; row++) {
    const angle = Math.max(0, row - 1) / segments * Math.PI / 2;
    const y = row === 0 ? 20 : radius * (1 - Math.sin(angle));
    const z = radius * (1 - Math.cos(angle));
    for (let side = 0; side < 2; side++) {
      const i = row * 2 + side;
      position.setXYZ(i, (side - 0.5) * width, y, z);
      normal.setXYZ(i, 0, Math.sin(angle), Math.cos(angle));
      // Feather the matte sweep onto the satin floor across the last metre.
      colors[i * 4 + 3] = 1 - THREE.MathUtils.smoothstep(z, radius - 1.4, radius);
      uv.setY(i, row === 0 ? 1 : (1 - angle / (Math.PI / 2)) * 0.28);
    }
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  return geometry;
}

export function createStage(scene, quality = {}) {
  const stageGroup = new THREE.Group();
  stageGroup.name = 'BaazGalleryStage';

  const wallGITex = createArchitecturalWallTexture();

  const wallBaseColor = new THREE.Color(0xe9ecf1);
  const wallDarkColor = new THREE.Color(0x0c0f14);
  const wallMat = new THREE.MeshStandardMaterial({
    color: wallBaseColor.clone(),
    map: wallGITex,
    roughness: 0.92,
    metalness: 0.0,
  });

  const stripeBaseColor = new THREE.Color(0xff6300);
  const stripeDarkColor = new THREE.Color(0x1f0c00);
  const stripeMat = new THREE.MeshStandardMaterial({
    color: stripeBaseColor.clone(),
    map: wallGITex,
    roughness: 0.68,
    metalness: 0.02,
  });

  const floorBaseColor = new THREE.Color(0xe4e8ee);
  const floorDarkColor = new THREE.Color(0x05070a);
  const floorMat = new THREE.MeshPhysicalMaterial({
    color: floorBaseColor.clone(),
    roughness: 0.27,
    metalness: 0.04,
    clearcoat: 0.92,
    clearcoatRoughness: 0.22,
    envMapIntensity: 1.05,
    transparent: true,
    opacity: 0.76,
  });

  const plinthBaseLightColor = new THREE.Color(0xf0f2f6);
  const plinthSpotlightSurfaceColor = new THREE.Color(0x090b0f);
  const plinthRoughnessTex = createPlinthMicroRoughnessTexture();
  const plinthMat = new THREE.MeshPhysicalMaterial({
    color: plinthBaseLightColor.clone(),
    roughness: 0.48,
    roughnessMap: plinthRoughnessTex,
    metalness: 0.02,
    clearcoat: 0.30,
    clearcoatRoughness: 0.28,
    envMapIntensity: 0.92,
  });

  const plinthBaseMat = new THREE.MeshStandardMaterial({
    color: 0x1a1e24,
    roughness: 0.82,
    metalness: 0.05,
  });

  // Live soft studio reflector beneath semi-translucent satin floor (multisample 0 + dirty-gated)
  const mirrorSize = quality.mirrorSize ?? (matchMedia('(pointer: coarse)').matches ? 256 : 384);
  const reflectionLod = { value: 0 };
  const floorReflector = new Reflector(new THREE.PlaneGeometry(68, 46), {
    clipBias: 0.003,
    textureWidth: mirrorSize,
    textureHeight: mirrorSize,
    color: 0xd8dee6,
    multisample: 0,
  });
  // A satin floor spreads the reflected image. Filter the existing capture
  // through its mip chain, generated only when the reflection is refreshed.
  const reflectionTexture = floorReflector.getRenderTarget().texture;
  reflectionTexture.generateMipmaps = true;
  reflectionTexture.minFilter = THREE.LinearMipmapLinearFilter;
  floorReflector.material.uniforms.uReflectionLod = reflectionLod;
  floorReflector.material.fragmentShader = 'uniform float uReflectionLod;\n' + floorReflector.material.fragmentShader.replace(
    'texture2DProj( tDiffuse, vUv )', 'textureLod(tDiffuse, vUv.xy / vUv.w, uReflectionLod)',
  );
  floorReflector.rotation.x = -Math.PI / 2;
  floorReflector.position.set(0, -0.184, -4.0);
  let reflectorDirty = true;
  let reflectorPaused = false;
  let lastReflectorCaptureAt = -Infinity;
  let reflectorDeferred = false;
  const reflectorRefreshMs = quality.cameraRefreshMs ?? 0;
  // Track the reflected product volume in the reflection target.
  // Accumulate motion against the last capture, so slow drags cannot drift.
  const mirrorProbes = [];
  for (const x of [-3, 3]) {
    for (const y of [-3.2, -0.36]) {
      for (const z of [-3.8, 2.8]) mirrorProbes.push(new THREE.Vector3(x, y, z));
    }
  }
  const capturedView = new THREE.Matrix4();
  const prevSeenView = new THREE.Matrix4();
  const currentView = new THREE.Matrix4();
  const capturedPoint = new THREE.Vector3();
  const currentPoint = new THREE.Vector3();
  const halfTexelNdc = (quality.mirrorMoveTolerance ?? 1.0) / floorReflector.getRenderTarget().width;
  const origReflectorBeforeRender = floorReflector.onBeforeRender;
  floorReflector.onBeforeRender = function (renderer, sceneArg, cameraArg, ...rest) {
    if (reflectorPaused || !floorReflector.visible || sceneArg.overrideMaterial) return;
    currentView.multiplyMatrices(cameraArg.projectionMatrix, cameraArg.matrixWorldInverse);
    const now = reflectorRefreshMs > 0 ? performance.now() : 0;
    if (!reflectorDirty) {
      let needsCapture = false;
      if (!currentView.equals(capturedView)) {
        for (let i = 0; i < mirrorProbes.length; i++) {
          const probe = mirrorProbes[i];
          capturedPoint.copy(probe).applyMatrix4(capturedView);
          currentPoint.copy(probe).applyMatrix4(currentView);
          if (
            Math.abs(currentPoint.x - capturedPoint.x) > halfTexelNdc ||
            Math.abs(currentPoint.y - capturedPoint.y) > halfTexelNdc
          ) {
            needsCapture = true;
            break;
          }
        }
      }
      if (!needsCapture) {
        prevSeenView.copy(currentView);
        return;
      }
      const settledOnLastPose = reflectorDeferred && currentView.equals(prevSeenView);
      if (!settledOnLastPose && reflectorRefreshMs > 0 && now - lastReflectorCaptureAt < reflectorRefreshMs) {
        reflectorDeferred = true;
        prevSeenView.copy(currentView);
        return;
      }
    }
    capturedView.copy(currentView);
    prevSeenView.copy(currentView);
    reflectorDirty = false;
    reflectorDeferred = false;
    lastReflectorCaptureAt = now;
    origReflectorBeforeRender.call(this, renderer, sceneArg, cameraArg, ...rest);
  };
  stageGroup.add(floorReflector);

  // Satin glossy studio floor at y = -0.18
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(68, 46), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.renderOrder = -3;
  floor.position.set(0, -0.18, -4.0);
  floor.receiveShadow = true;
  stageGroup.add(floor);

  const backdropSettings = {
    wallZ: -10.8,
    stripeX: -5.4,
    stripeWidth: 1.5,
    stripeColor: '#ffffff',
    wallColor: '#ffffff',
    floorColor: '#e4e8ee',
    reflectionStrength: 0.26,
    reflectionSharpness: 0.65,
    plinthColor: '#f0f2f6',
  };

  // Main rear gallery wall pushed far back for deep architectural gallery feel
  const sweepMat = wallMat.clone();
  sweepMat.color = wallMat.color;
  sweepMat.transparent = sweepMat.vertexColors = true;
  const backWall = new THREE.Mesh(createSweep(68), sweepMat);
  backWall.renderOrder = -2;
  backWall.position.set(0, -0.181, backdropSettings.wallZ);
  backWall.receiveShadow = true;
  stageGroup.add(backWall);

  // Signature Baaz #FF6300 vertical wall stripe on left (unit width scaled by stripeWidth)
  const stripe = new THREE.Mesh(createSweep(1), stripeMat);
  stripe.position.set(backdropSettings.stripeX, -0.179, backdropSettings.wallZ + 0.02);
  stripeMat.transparent = stripeMat.vertexColors = true;
  stripe.renderOrder = -1;
  stripe.scale.x = backdropSettings.stripeWidth;
  stripe.receiveShadow = true;
  stageGroup.add(stripe);

  // Architectural ceiling cap (no hard frustum shadow onto plinth)
  const ceilingSlab = new THREE.Mesh(new THREE.PlaneGeometry(68, 40), wallMat);
  ceilingSlab.rotation.x = Math.PI / 2;
  ceilingSlab.position.set(0, 9.2, -3.0);
  ceilingSlab.castShadow = false;
  stageGroup.add(ceilingSlab);

  // Right far return wall
  const rightReturnWall = new THREE.Mesh(new THREE.PlaneGeometry(36, 22), wallMat);
  rightReturnWall.rotation.y = -Math.PI / 2;
  rightReturnWall.position.set(12.2, 8.2, -1.0);
  rightReturnWall.receiveShadow = true;
  stageGroup.add(rightReturnWall);

  // Left far return wall
  const leftReturnWall = new THREE.Mesh(new THREE.PlaneGeometry(36, 22), wallMat);
  leftReturnWall.rotation.y = Math.PI / 2;
  leftReturnWall.position.set(-12.2, 8.2, -1.0);
  leftReturnWall.receiveShadow = true;
  stageGroup.add(leftReturnWall);

  // Elevated circular white plinth (bottom-to-top profile ensures +Y outward top normals)
  const plinthRadius = 3.28;
  const plinthPoints = [
    new THREE.Vector2(0.0, -0.14),
    new THREE.Vector2(plinthRadius - 0.015, -0.14),
    new THREE.Vector2(plinthRadius, -0.132),
    new THREE.Vector2(plinthRadius, -0.022),
    new THREE.Vector2(plinthRadius - 0.025, 0.0),
    new THREE.Vector2(0.0, 0.0),
  ];
  const plinthGeo = new THREE.LatheGeometry(plinthPoints, 80);
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  stageGroup.add(plinth);

  // Recessed shadow plinth under-lip (tucked under plinth; no castShadow needed)
  const plinthFootGeo = new THREE.CylinderGeometry(plinthRadius - 0.09, plinthRadius - 0.11, 0.045, 64);
  const plinthFoot = new THREE.Mesh(plinthFootGeo, plinthBaseMat);
  plinthFoot.position.y = -0.158;
  plinthFoot.castShadow = false;
  plinthFoot.receiveShadow = true;
  stageGroup.add(plinthFoot);

  scene.add(stageGroup);

  let lastReflSpotlightMix = -1;
  let lastStageMix = -1;
  let gen1Mix = 0;
  let stripeMatchesWall = false;
  const v2WallColor = wallBaseColor.clone();
  const v2FloorColor = floorBaseColor.clone();
  const v2PlinthColor = plinthBaseLightColor.clone();
  const v2StripeColor = stripeBaseColor.clone();
  const gen1WallColor = new THREE.Color('#adb7c6');
  const gen1FloorColor = new THREE.Color('#9ea9b9');
  const gen1PlinthColor = new THREE.Color('#dde2ea');
  const prevGen1Wall = new THREE.Color();
  const prevGen1Floor = new THREE.Color();
  const prevGen1Plinth = new THREE.Color();
  let lastGen1Mix = -1;

  const updateBlendedBaseColors = () => {
    wallBaseColor.copy(v2WallColor).lerp(gen1WallColor, gen1Mix);
    floorBaseColor.copy(v2FloorColor).lerp(gen1FloorColor, gen1Mix);
    plinthBaseLightColor.copy(v2PlinthColor).lerp(gen1PlinthColor, gen1Mix);
    plinthSpotlightSurfaceColor.copy(plinthBaseLightColor).multiplyScalar(0.024);
    if (stripeMatchesWall) {
      stripeBaseColor.copy(wallBaseColor);
      stripeDarkColor.copy(stripeBaseColor).multiplyScalar(0.009);
      stripe.visible = false;
    } else {
      stripeBaseColor.copy(v2StripeColor);
      stripeDarkColor.copy(stripeBaseColor).multiplyScalar(0.009);
      stripe.visible = true;
    }
    lastStageMix = -1;
  };

  const applyBackdrop = () => {
    reflectionLod.value = (1 - backdropSettings.reflectionSharpness) * 2.4;
    backWall.position.z = backdropSettings.wallZ;
    stripe.position.set(backdropSettings.stripeX, -0.179, backdropSettings.wallZ + 0.02);
    stripe.scale.x = backdropSettings.stripeWidth;

    v2StripeColor.set(backdropSettings.stripeColor);
    v2WallColor.set(backdropSettings.wallColor);
    stripeMatchesWall = v2StripeColor.equals(v2WallColor);
    if (backdropSettings.floorColor) {
      v2FloorColor.set(backdropSettings.floorColor);
    }
    if (backdropSettings.plinthColor) {
      v2PlinthColor.set(backdropSettings.plinthColor);
    }
    updateBlendedBaseColors();
    reflectorDirty = true;
  };
  applyBackdrop();

  return {
    group: stageGroup,
    backdropSettings,
    bindStudioEnvironment() {
      for (const material of [floorMat, plinthMat]) {
        material.envMap = scene.environment;
        material.envMapRotation.copy(scene.environmentRotation);
      }
    },
    setGen1Backdrop(mix, cfg) {
      const nextMix = THREE.MathUtils.clamp(mix, 0, 1);
      if (cfg?.wallColor) gen1WallColor.set(cfg.wallColor);
      if (cfg?.floorColor) gen1FloorColor.set(cfg.floorColor);
      if (cfg?.plinthColor) gen1PlinthColor.set(cfg.plinthColor);
      if (
        Math.abs(nextMix - lastGen1Mix) > 1e-4 ||
        !gen1WallColor.equals(prevGen1Wall) ||
        !gen1FloorColor.equals(prevGen1Floor) ||
        !gen1PlinthColor.equals(prevGen1Plinth)
      ) {
        gen1Mix = nextMix;
        lastGen1Mix = nextMix;
        prevGen1Wall.copy(gen1WallColor);
        prevGen1Floor.copy(gen1FloorColor);
        prevGen1Plinth.copy(gen1PlinthColor);
        updateBlendedBaseColors();
      }
    },
    applyBackdrop,
    markReflectorDirty() {
      reflectorDirty = true;
    },
    setReflectorPaused(paused) {
      const next = Boolean(paused);
      if (reflectorPaused && !next) {
        reflectorDirty = true;
      }
      reflectorPaused = next;
    },
    setTransparentMode(enabled) {
      stageGroup.visible = !enabled;
      reflectorDirty = true;
    },
    update(spotlightMix) {
      if (spotlightMix === lastStageMix) return;
      lastStageMix = spotlightMix;
      const darken = spotlightMix * 0.995;
      wallMat.color.copy(wallBaseColor).lerp(wallDarkColor, darken);
      floorMat.color.copy(floorBaseColor).lerp(floorDarkColor, darken);
      stripeMat.color.copy(stripeBaseColor).lerp(stripeDarkColor, darken);
      plinthMat.color.copy(plinthBaseLightColor).lerp(plinthSpotlightSurfaceColor, spotlightMix);

      // Kill grazing-angle HDRI clearcoat reflections on floor & plinth in dark mode so floor matches dark wall!
      floorMat.envMapIntensity = THREE.MathUtils.lerp(1.05, 0.015, spotlightMix);
      floorMat.clearcoat = THREE.MathUtils.lerp(0.92, 0.03, spotlightMix);
      plinthMat.envMapIntensity = THREE.MathUtils.lerp(0.92, 0.02, spotlightMix);
      plinthMat.clearcoat = THREE.MathUtils.lerp(0.30, 0.04, spotlightMix);

      // Disable live reflector completely in dark mode
      const nextReflVisible = spotlightMix < 0.35 && backdropSettings.reflectionStrength > 0;
      if (
        (nextReflVisible && !floorReflector.visible) ||
        (nextReflVisible && Math.abs(spotlightMix - lastReflSpotlightMix) > 0.005)
      ) {
        reflectorDirty = true;
        lastReflSpotlightMix = spotlightMix;
      }
      floorReflector.visible = nextReflVisible;
      floorMat.opacity = THREE.MathUtils.lerp(1 - backdropSettings.reflectionStrength, 1.0, THREE.MathUtils.smoothstep(spotlightMix, 0, 0.35));
    },
    dispose() {
      wallGITex.dispose();
      plinthRoughnessTex.dispose();
      floorReflector.dispose();
      stageGroup.traverse((obj) => {
        if (obj.isMesh) {
          obj.geometry?.dispose();
          obj.material?.dispose();
        }
      });
    },
  };
}
