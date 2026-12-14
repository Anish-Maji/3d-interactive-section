import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

function buildStudioEnvironment(renderer) {
  const envScene = new THREE.Scene();
  const disposables = [];

  const track = (geo, mat) => {
    disposables.push(geo, mat);
    return new THREE.Mesh(geo, mat);
  };

  // Dark studio velvet shell creates dramatic specular strip contrast on glossy clearcoat & chrome
  const shell = track(
    new THREE.BoxGeometry(18, 11, 18),
    new THREE.MeshBasicMaterial({ color: 0x181d26, side: THREE.BackSide }),
  );
  envScene.add(shell);

  // Subtle ambient sky dome
  const skyCeiling = track(
    new THREE.PlaneGeometry(14, 14),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.45, 1.5, 1.6),
      side: THREE.DoubleSide,
    }),
  );
  skyCeiling.position.set(0, 5.2, 0);
  skyCeiling.rotation.x = Math.PI / 2;
  envScene.add(skyCeiling);

  // Crisp narrow overhead automotive strip-softbox
  const topSoftbox = track(
    new THREE.PlaneGeometry(9.0, 2.2),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(11.5, 11.2, 10.6),
      side: THREE.DoubleSide,
    }),
  );
  topSoftbox.position.set(0, 4.9, 1.0);
  topSoftbox.rotation.x = Math.PI / 2.1;
  envScene.add(topSoftbox);

  // Left sunlit window softbox
  const leftSoftbox = track(
    new THREE.PlaneGeometry(5.5, 4.8),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(11.0, 10.2, 8.8),
      side: THREE.DoubleSide,
    }),
  );
  leftSoftbox.position.set(-7.8, 2.6, 2.2);
  leftSoftbox.lookAt(0, 0.8, 0);
  envScene.add(leftSoftbox);

  // Cool architectural right rim strip
  const rightFillCard = track(
    new THREE.PlaneGeometry(3.4, 5.2),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(5.5, 6.2, 7.6),
      side: THREE.DoubleSide,
    }),
  );
  rightFillCard.position.set(7.8, 2.6, -1.6);
  rightFillCard.lookAt(0, 0.8, 0);
  envScene.add(rightFillCard);

  // Warm amber accent card echoing the left studio wall stripe
  const amberBounce = track(
    new THREE.PlaneGeometry(3.2, 4.5),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(3.2, 1.5, 0.3),
      side: THREE.DoubleSide,
    }),
  );
  amberBounce.position.set(-6.2, 1.8, -5.5);
  amberBounce.lookAt(0, 1.0, 0);
  envScene.add(amberBounce);

  // Dark studio side baffles for sharp reflection falloff on curved panels
  const leftFlag = track(
    new THREE.PlaneGeometry(2.8, 5.4),
    new THREE.MeshBasicMaterial({ color: 0x0a0c10, side: THREE.DoubleSide }),
  );
  leftFlag.position.set(-5.2, 2.0, 5.8);
  leftFlag.lookAt(0, 0.8, 0);
  envScene.add(leftFlag);

  const rightFlag = track(
    new THREE.PlaneGeometry(2.8, 5.4),
    new THREE.MeshBasicMaterial({ color: 0x0a0c10, side: THREE.DoubleSide }),
  );
  rightFlag.position.set(5.2, 2.0, 5.2);
  rightFlag.lookAt(0, 0.8, 0);
  envScene.add(rightFlag);

  // Soft studio floor bounce
  const floorBounce = track(
    new THREE.PlaneGeometry(14, 14),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.3, 1.35, 1.45),
      side: THREE.DoubleSide,
    }),
  );
  floorBounce.position.set(0, -5.1, 0);
  floorBounce.rotation.x = -Math.PI / 2;
  envScene.add(floorBounce);

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTarget = pmremGenerator.fromScene(envScene, 0.03);
  pmremGenerator.dispose();

  for (const item of disposables) item.dispose();
  return envTarget;
}

// Binary copies of the two 64x64 RGBA tables from three r175 RectAreaLightTexturesLib.
async function loadAreaLightTables(renderer) {
  const full = renderer.extensions.has('OES_texture_float_linear');
  const precision = full ? 'FLOAT' : 'HALF';
  const response = await fetch(`./env/area-light-${precision.toLowerCase()}.bin`);
  if (!response.ok) throw new Error(`Area-light tables failed to load (${response.status})`);
  const buffer = await response.arrayBuffer();
  const values = full ? new Float32Array(buffer) : new Uint16Array(buffer);
  const length = 64 * 64 * 4;
  if (values.length !== 2 * length) throw new Error('Incomplete area-light tables');
  for (let i = 0; i < 2; i++) {
    const texture = new THREE.DataTexture(values.subarray(i * length, (i + 1) * length),
      64, 64, THREE.RGBAFormat, full ? THREE.FloatType : THREE.HalfFloatType);
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    THREE.UniformsLib[`LTC_${precision}_${i + 1}`] = texture;
  }
}

export function createLighting(scene, renderer, qualityOrLimited = false) {
  const quality = typeof qualityOrLimited === 'object' && qualityOrLimited !== null ? qualityOrLimited : null;
  const limitedGpu = Boolean(typeof qualityOrLimited === 'boolean' ? qualityOrLimited : quality?.tier === 'low');
  const tablesReady = loadAreaLightTables(renderer);

  // The stage waits for ready before rendering. Build the procedural PMREM
  // only if the real HDR fails, rather than generating and discarding it.
  let envTarget = null;
  scene.environmentIntensity = 0.56;
  if (scene.environmentRotation) {
    scene.environmentRotation.y = 0.95;
  }

  // Load high-contrast 32-bit studio softbox HDRI for photographic reflections & sculptural contrast
  const ready = new Promise((resolve) => {
    const rgbeLoader = new RGBELoader();
    rgbeLoader.load(
      './env/studio_small_08_1k.hdr',
      (hdrTex) => {
        const pmrem = new THREE.PMREMGenerator(renderer);
        pmrem.compileEquirectangularShader();
        const realEnvTarget = pmrem.fromEquirectangular(hdrTex);
        hdrTex.dispose();
        pmrem.dispose();

        const oldTarget = envTarget;
        envTarget = realEnvTarget;
        scene.environment = envTarget.texture;
        oldTarget?.dispose();
        resolve(true);
      },
      undefined,
      () => {
        envTarget = buildStudioEnvironment(renderer);
        scene.environment = envTarget.texture;
        resolve(false);
      },
    );
  });

  const brightBg = new THREE.Color(0xe9ecf1);
  const darkBg = new THREE.Color(0x040507);
  const bgColor = brightBg.clone();
  scene.background = bgColor;

  // The broad front book light shapes painted panels. The narrower strip behind
  // camera-right produces a distinct edge on rubber, cast metal and glass.
  const softbox = new THREE.RectAreaLight(0xfff4e9, 2.35, 3.8, 2.25);
  softbox.position.set(-3.25, 3.15, 2.95);
  softbox.lookAt(0, 1.0, 0.35);
  scene.add(softbox);

  const edgeStrip = new THREE.RectAreaLight(0xd6e6ff, 5.4, 0.54, 4.0);
  edgeStrip.position.set(2.65, 2.4, -1.55);
  edgeStrip.lookAt(0, 1.1, 0.4);
  scene.add(edgeStrip);

  // Minimal ambient bounce so shadow sides retain deep, photographic contrast
  const hemiLight = new THREE.HemisphereLight(0xf2f6ff, 0x8f99a8, 0.07);
  hemiLight.position.set(0, 8, 0);
  scene.add(hemiLight);

  // Primary left-high directional key casting silky VSM studio shadows
  const keyShadowSize = quality?.keyShadowSize ?? (limitedGpu ? 1024 : 2048);
  const spotShadowSize = quality?.spotShadowSize ?? 1024;
  const keyLight = new THREE.DirectionalLight(0xfff5ea, 2.85);
  keyLight.position.set(-4.6, 6.0, 3.8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.setScalar(keyShadowSize);
  keyLight.shadow.camera.near = 1.0;
  keyLight.shadow.camera.far = 20.0;
  keyLight.shadow.camera.left = -4.4;
  keyLight.shadow.camera.right = 4.4;
  keyLight.shadow.camera.top = 3.6;
  keyLight.shadow.camera.bottom = -2.4;
  keyLight.shadow.bias = -0.00025;
  keyLight.shadow.normalBias = 0.015;
  // Three.js shares the VSM blur materials across both lights.
  const shadowBlurSamples = quality?.shadowBlurSamples ?? 8;
  keyLight.shadow.blurSamples = shadowBlurSamples;
  keyLight.shadow.radius = 5.5;
  scene.add(keyLight);

  // Focus SpotLight (kept visible & shadow-enabled at intensity 0 so Three.js never recompiles shaders mid-transition)
  const spotLight = new THREE.SpotLight(0xfff5e9, 0, 10.8, 0.38, 0.78, 2.0);
  spotLight.position.set(0, 4.1, 1.25);
  spotLight.visible = true;
  spotLight.castShadow = true;
  spotLight.shadow.mapSize.set(spotShadowSize, spotShadowSize);
  spotLight.shadow.camera.near = 0.5;
  spotLight.shadow.camera.far = 11.5;
  spotLight.shadow.bias = -0.00025;
  spotLight.shadow.normalBias = 0.015;
  spotLight.shadow.focus = 0.92;
  spotLight.shadow.blurSamples = shadowBlurSamples;
  spotLight.shadow.radius = 5.5;
  scene.add(spotLight);
  scene.add(spotLight.target);

  // Lightweight zero-shadow practical bounce lights for Hawkeye display & Scooter headlight spill
  const hawkeyeScreenLight = new THREE.PointLight(0x7cc8ff, 0.25, 2.2, 2.0);
  hawkeyeScreenLight.castShadow = false;
  hawkeyeScreenLight.position.set(1.9, 1.15, 0.45);
  scene.add(hawkeyeScreenLight);

  const headlightBounceLight = new THREE.PointLight(0xf0f6ff, 0.0, 2.6, 2.0);
  headlightBounceLight.castShadow = false;
  headlightBounceLight.position.set(-1.65, 0.58, 1.45);
  scene.add(headlightBounceLight);

  const spotlightCone = {
    origin: spotLight.position,
    target: spotLight.target.position,
    radius: 0,
  };

  // Subtle volumetric light-shaft cone (apex at origin, expanding along +Z)
  const coneGeo = new THREE.ConeGeometry(1, 1, 48, 1, true);
  coneGeo.translate(0, -0.5, 0);
  coneGeo.rotateX(-Math.PI / 2);

  const coneMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      uColor: { value: new THREE.Color(0xfff1dc) },
      uOpacity: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPosition.xyz);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        if (uOpacity <= 0.001) discard;
        float fresnel = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 2.2);
        float topFade = 1.0 - smoothstep(0.80, 1.0, vUv.y);
        float bottomFade = smoothstep(0.0, 0.44, vUv.y);
        float alpha = fresnel * topFade * bottomFade * uOpacity;
        if (alpha <= 0.002) discard;
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
  });

  const coneMesh = new THREE.Mesh(coneGeo, coneMat);
  coneMesh.userData.excludeFromAO = true;
  coneMesh.visible = false;
  coneMesh.frustumCulled = false;
  scene.add(coneMesh);

  let transparentBg = false;
  let spotlightMix = 0;
  const desiredSpotPos = new THREE.Vector3(0, 4.1, 1.25);
  const desiredTargetPos = new THREE.Vector3(0, 0.8, 0);
  const prevSpotPos = new THREE.Vector3();
  const prevTargetPos = new THREE.Vector3();
  const beamDir = new THREE.Vector3();
  const beamEnd = new THREE.Vector3();
  let desiredSpotAngle = 0.38;
  let hasInitializedSpot = false;
  const shadowLights = [keyLight, spotLight];
  for (const light of shadowLights) {
    light.shadow.autoUpdate = false;
    light.shadow.needsUpdate = true;
  }
  const invalidateShadows = () => {
    let anyNeedsUpdate = false;
    for (const light of shadowLights) {
      const needs = !light.shadow.map || light.intensity > 0;
      light.shadow.needsUpdate = needs;
      if (needs) anyNeedsUpdate = true;
    }
    if (anyNeedsUpdate) {
      renderer.shadowMap.needsUpdate = true;
    }
  };

  let lastAppliedMix = -1;
  let lastAppliedCenterStage = null;
  let lastAppliedSpotProduct = undefined;
  let lastAppliedTransparentBg = null;
  let lastConeMix = -1;
  let gen1Mix = 0;
  let gen1EnvTarget = 0.42;
  let gen1KeyTarget = 3.15;

  return {
    ready: Promise.all([ready, tablesReady]),
    invalidateShadows,
    setGen1Lighting(mix, cfg) {
      const nextMix = THREE.MathUtils.clamp(mix, 0, 1);
      const nextEnv = cfg?.envIntensity ?? gen1EnvTarget;
      const nextKey = cfg?.keyIntensity ?? gen1KeyTarget;
      if (
        Math.abs(nextMix - gen1Mix) > 1e-4 ||
        Math.abs(nextEnv - gen1EnvTarget) > 1e-4 ||
        Math.abs(nextKey - gen1KeyTarget) > 1e-4
      ) {
        gen1Mix = nextMix;
        gen1EnvTarget = nextEnv;
        gen1KeyTarget = nextKey;
        lastAppliedMix = -1;
      }
    },
    setTransparentBg(enabled) {
      transparentBg = Boolean(enabled);
      lastAppliedTransparentBg = null;
      if (transparentBg) {
        scene.background = null;
      } else {
        bgColor.copy(brightBg).lerp(darkBg, spotlightMix * 0.99);
        scene.background = bgColor;
      }
    },
    get spotlightMix() {
      return spotlightMix;
    },
    getSpotlightCone() {
      spotlightCone.radius =
        Math.tan(spotLight.angle) * spotlightCone.origin.distanceTo(spotlightCone.target);
      return spotlightCone;
    },
    update(dt, spotlightProduct, productEntry, isCenterStage = false) {
      const prevMix = spotlightMix;
      const wantsDarkSpotlight = Boolean(spotlightProduct);
      const targetSpotMix = wantsDarkSpotlight ? 1 : 0;
      const spotSpeed = targetSpotMix > spotlightMix ? 4.4 : 5.8;
      spotlightMix += (targetSpotMix - spotlightMix) * (1 - Math.exp(-spotSpeed * dt));
      if (Math.abs(spotlightMix - targetSpotMix) < 0.001) spotlightMix = targetSpotMix;

      let spotMoved = false;
      if (wantsDarkSpotlight && productEntry) {
        const { config, group } = productEntry;
        const sizeY = (group.userData.size?.y ?? config.targetHeight) * group.scale.y;
        const pos = group.position;
        if (isCenterStage) {
          desiredSpotPos.set(pos.x - 1.45, pos.y + 4.25, pos.z + 1.95);
          desiredTargetPos.set(pos.x, pos.y + sizeY * 0.42, pos.z);
          desiredSpotAngle = Math.max(0.42, config.spotAngle + 0.06);
        } else if (spotlightProduct === 'phone') {
          // Both stands can be offset from the wrapper origin in the layout.
          productEntry.anchorNode.getWorldPosition(desiredTargetPos);
          desiredSpotPos.copy(desiredTargetPos);
          desiredSpotPos.x -= 0.65;
          desiredSpotPos.y += 2.9;
          desiredSpotPos.z += 1.55;
          desiredSpotAngle = 0.54;
        } else {
          desiredSpotPos.set(
            pos.x + config.spotOffset[0],
            pos.y + config.spotOffset[1],
            pos.z + config.spotOffset[2],
          );
          desiredTargetPos.set(pos.x, pos.y + sizeY * 0.38, pos.z);
          desiredSpotAngle = config.spotAngle;
        }

        const prevSpotAngle = spotLight.angle;
        prevSpotPos.copy(spotLight.position);
        prevTargetPos.copy(spotLight.target.position);

        if (!hasInitializedSpot || spotlightMix < 0.02) {
          spotLight.position.copy(desiredSpotPos);
          spotLight.target.position.copy(desiredTargetPos);
          spotLight.angle = desiredSpotAngle;
          hasInitializedSpot = true;
        } else {
          const trackAlpha = 1 - Math.exp(-10.0 * dt);
          spotLight.position.lerp(desiredSpotPos, trackAlpha);
          spotLight.target.position.lerp(desiredTargetPos, trackAlpha);
          spotLight.angle += (desiredSpotAngle - spotLight.angle) * trackAlpha;
        }
        spotLight.target.updateMatrixWorld();

        spotMoved =
          prevSpotPos.distanceToSquared(spotLight.position) > 1e-6 ||
          prevTargetPos.distanceToSquared(spotLight.target.position) > 1e-6 ||
          Math.abs(prevSpotAngle - spotLight.angle) > 1e-6;
      } else if (spotlightMix === 0) {
        hasInitializedSpot = false;
      }

      // Keep castShadow & visible constant so Three.js never recompiles ~70 PBR shaders mid-transition
      // A light that was fully off may have missed caster movement.
      const keyWoke = prevMix === 1 && spotlightMix < 1;
      const spotWoke = prevMix === 0 && spotlightMix > 0;
      const shadowDirty = spotMoved || spotWoke || keyWoke;
      if (keyWoke) {
        keyLight.shadow.needsUpdate = true;
        renderer.shadowMap.needsUpdate = true;
      }
      if (spotMoved || spotWoke) {
        spotLight.shadow.needsUpdate = true;
        renderer.shadowMap.needsUpdate = true;
      }

      const lightingStateChanged =
        spotlightMix !== lastAppliedMix ||
        isCenterStage !== lastAppliedCenterStage ||
        spotlightProduct !== lastAppliedSpotProduct ||
        transparentBg !== lastAppliedTransparentBg;

      if (lightingStateChanged) {
        lastAppliedMix = spotlightMix;
        lastAppliedCenterStage = isCenterStage;
        lastAppliedSpotProduct = spotlightProduct;
        lastAppliedTransparentBg = transparentBg;

        const heroMix = isCenterStage ? spotlightMix :
          (spotlightProduct === 'phone' ? spotlightMix * 0.55 : 0);
        const galleryMix = 1 - spotlightMix;
        const galleryKey = THREE.MathUtils.lerp(2.85, gen1KeyTarget, gen1Mix);
        const galleryEnv = THREE.MathUtils.lerp(0.56, gen1EnvTarget, gen1Mix);
        softbox.intensity = 2.35 * galleryMix + 5.8 * heroMix;
        edgeStrip.intensity = 5.4 * galleryMix + 10.8 * heroMix;
        hemiLight.intensity = 0.07 * galleryMix + 0.025;
        keyLight.intensity = galleryKey * galleryMix;
        const darkEnvIntensity = isCenterStage ? 0.38 : (spotlightProduct === 'phone' ? 0.24 : 0.06);
        scene.environmentIntensity = THREE.MathUtils.lerp(galleryEnv, darkEnvIntensity, spotlightMix);
        hawkeyeScreenLight.intensity = spotlightProduct === 'phone'
          ? 0.25 + 1.45 * spotlightMix
          : 0.25 * (1 - spotlightMix);
        headlightBounceLight.intensity = spotlightProduct === 'scooter' && !isCenterStage
          ? 0.95 * spotlightMix
          : 0.0;
        if (transparentBg) {
          scene.background = null;
        } else {
          bgColor.copy(brightBg).lerp(darkBg, spotlightMix * 0.99);
          scene.background = bgColor;
        }

        // Dramatic downward spotlight
        spotLight.intensity = (isCenterStage ? 74.0 : spotlightProduct === 'phone' ? 81.0 : 102.0) * Math.pow(spotlightMix, 0.85);
      }

      if (spotlightMix > 0.01) {
        const coneWasHidden = !coneMesh.visible;
        if (coneWasHidden) coneMesh.visible = true;
        if (coneWasHidden || spotMoved || spotWoke) {
          beamDir.subVectors(spotLight.target.position, spotLight.position).normalize();
          const tGround =
            beamDir.y < -0.05
              ? Math.min(7.5, -spotLight.position.y / beamDir.y)
              : spotLight.position.distanceTo(spotLight.target.position) * 1.25;
          const beamLen = Math.max(1.5, tGround);
          const coneRadius = Math.tan(spotLight.angle) * beamLen * 0.88;

          beamEnd.copy(spotLight.position).addScaledVector(beamDir, beamLen);
          coneMesh.position.copy(spotLight.position);
          coneMesh.lookAt(beamEnd);
          coneMesh.scale.set(coneRadius, coneRadius, beamLen);
        }
        if (coneWasHidden || spotlightMix !== lastConeMix) {
          lastConeMix = spotlightMix;
          coneMat.uniforms.uOpacity.value = 0.095 * Math.pow(spotlightMix, 1.2);
        }
      } else if (coneMesh.visible || lastConeMix !== 0) {
        coneMesh.visible = false;
        coneMat.uniforms.uOpacity.value = 0.0;
        lastConeMix = 0;
      }

      return { spotlightMix, shadowDirty };
    },
    dispose() {
      for (const light of shadowLights) light.shadow.dispose();
      envTarget?.dispose();
      coneGeo.dispose();
      coneMat.dispose();
    },
  };
}
