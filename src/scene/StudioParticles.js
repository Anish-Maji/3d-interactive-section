import * as THREE from 'three';

const MOTE_COUNT = 75;
const FALLBACK_ORIGIN = new THREE.Vector3(0, 4.1, 1.25);
const FALLBACK_TARGET = new THREE.Vector3(0, 0.8, 0);
const UP_Y = new THREE.Vector3(0, 1, 0);
const UP_X = new THREE.Vector3(1, 0, 0);

/**
 * Soft, slow-drifting warm-gold atmospheric dust motes confined to the active
 * spotlight cone volume, with linearized scene-depth fade and zero GPU cost
 * while idle on the Base Stage.
 */
export class StudioParticles {
  constructor(scene, { depthTexture = null, camera = null } = {}) {
    this.scene = scene;
    this.camera = camera;
    this.enabled = true;
    this._time = 0;

    this._axis = new THREE.Vector3(0, -1, 0);
    this._right = new THREE.Vector3(1, 0, 0);
    this._up = new THREE.Vector3(0, 0, 1);

    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(MOTE_COUNT * 3);
    const seeds = new Float32Array(MOTE_COUNT * 4);
    const motions = new Float32Array(MOTE_COUNT * 3);

    let seed = 7919;
    const nextRand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < MOTE_COUNT; i++) {
      // Distribute axially with slight bias toward the lower cone near the hero product
      const axial = Math.pow(nextRand(), 0.78);
      const radial = nextRand();
      const angle = nextRand() * Math.PI * 2;
      const phase = nextRand();

      seeds[i * 4] = axial;
      seeds[i * 4 + 1] = radial;
      seeds[i * 4 + 2] = angle;
      seeds[i * 4 + 3] = phase;

      motions[i * 3] = nextRand(); // drift rate & swirl variance
      motions[i * 3 + 1] = nextRand(); // size scale
      motions[i * 3 + 2] = 0.55 + nextRand() * 0.45; // base luminance
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    geometry.setAttribute('aMotion', new THREE.BufferAttribute(motions, 3));

    this._material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      uniforms: {
        tSceneDepth: { value: depthTexture },
        uHasDepth: { value: depthTexture ? 1.0 : 0.0 },
        uResolution: { value: new THREE.Vector2(1440, 900) },
        uCameraNear: { value: camera?.near ?? 0.1 },
        uCameraFar: { value: camera?.far ?? 60.0 },
        uTime: { value: 0 },
        uSpotlightMix: { value: 0 },
        uConeOrigin: { value: FALLBACK_ORIGIN.clone() },
        uConeAxis: { value: new THREE.Vector3(0, -0.935, -0.354) },
        uConeRight: { value: new THREE.Vector3(1, 0, 0) },
        uConeUp: { value: new THREE.Vector3(0, 0.354, -0.935) },
        uConeLength: { value: 3.53 },
        uConeRadius: { value: 1.38 },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        attribute vec3 aMotion;

        uniform vec2 uResolution;
        uniform float uTime;
        uniform float uSpotlightMix;
        uniform vec3 uConeOrigin;
        uniform vec3 uConeAxis;
        uniform vec3 uConeRight;
        uniform vec3 uConeUp;
        uniform float uConeLength;
        uniform float uConeRadius;

        varying float vParticleLinDepth;
        varying float vBrightness;
        varying vec3 vColor;

        void main() {
          float t = uTime;
          float phase = aSeed.w;
          // Slow upward thermal convection inside the beam
          float flow = fract(aSeed.x - t * (0.011 + 0.009 * aMotion.x));
          float s = mix(0.16, 1.28, flow);

          float endFade = smoothstep(0.16, 0.34, s) * (1.0 - smoothstep(1.02, 1.28, s));
          float radial = sqrt(aSeed.y);
          float coneEdgeFade = 1.0 - smoothstep(0.35, 1.0, radial);
          float theta = aSeed.z + t * (0.055 * (aMotion.x - 0.5));
          float localR = uConeRadius * s * 0.52 * radial;

          vec3 worldPos =
            uConeOrigin +
            uConeAxis * (uConeLength * s) +
            uConeRight * (cos(theta) * localR + sin(t * 0.34 + phase * 6.2831) * 0.048) +
            uConeUp * (sin(theta) * localR + cos(t * 0.29 + phase * 8.17) * 0.048);

          float floorFade = smoothstep(-0.04, 0.16, worldPos.y);
          float twinkle = 0.70 + 0.30 * sin(t * (0.85 + aMotion.x * 0.75) + phase * 6.2831);
          vBrightness = aMotion.z * endFade * coneEdgeFade * floorFade * twinkle;

          // Subtle cool-warm studio dust tint
          vColor = mix(vec3(0.88, 0.91, 0.96), vec3(0.98, 0.94, 0.88), aMotion.y);

          vec4 mvPos = viewMatrix * vec4(worldPos, 1.0);
          vParticleLinDepth = -mvPos.z;

          if (vBrightness <= 0.002 || vParticleLinDepth <= 0.15) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            return;
          }

          gl_Position = projectionMatrix * mvPos;
          float worldDiameter = 0.004 + aMotion.y * 0.005;
          gl_PointSize = clamp((worldDiameter * uResolution.y * 1.74) / max(0.8, vParticleLinDepth), 1.2, 4.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tSceneDepth;
        uniform float uHasDepth;
        uniform vec2 uResolution;
        uniform float uCameraNear;
        uniform float uCameraFar;
        uniform float uSpotlightMix;

        varying float vParticleLinDepth;
        varying float vBrightness;
        varying vec3 vColor;

        float linearizeDepth(float d, float nearZ, float farZ) {
          float ndcZ = d * 2.0 - 1.0;
          return (2.0 * nearZ * farZ) / max(0.0001, farZ + nearZ - ndcZ * (farZ - nearZ));
        }

        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float dist = length(p);
          if (dist > 0.5) discard;

          float core = exp(-dist * dist * 18.0);
          float outer = 1.0 - smoothstep(0.28, 0.5, dist);
          float radialFalloff = core * outer;

          float depthFade = 1.0;
          if (uHasDepth > 0.5) {
            vec2 screenUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
            float rawDepth = texture2D(tSceneDepth, screenUv).r;
            float sceneLinDepth = linearizeDepth(rawDepth, uCameraNear, uCameraFar);
            depthFade = clamp((sceneLinDepth - vParticleLinDepth) / 0.35, 0.0, 1.0);
          }

          float spotFade = smoothstep(0.04, 0.38, uSpotlightMix);
          float alpha = radialFalloff * vBrightness * depthFade * spotFade * 0.18;
          if (alpha <= 0.002) discard;

          gl_FragColor = vec4(vColor, alpha);
        }
      `,
    });

    this.points = new THREE.Points(geometry, this._material);
    this.points.name = 'StudioSpotlightDustMotes';
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.userData.excludeFromAO = true;
    this.scene.add(this.points);
  }

  setResolution(width, height) {
    this._material.uniforms.uResolution.value.set(Math.max(1, width), Math.max(1, height));
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      this.points.visible = false;
    }
  }

  update(dt, spotlightMix, spotlightInfo = null) {
    if (!this.enabled || spotlightMix <= 0.04) {
      this.points.visible = false;
      return false;
    }

    const step = Math.min(0.05, Math.max(0, dt || 0));
    this._time += step;

    const u = this._material.uniforms;
    u.uTime.value = this._time;
    u.uSpotlightMix.value = spotlightMix;
    if (this.camera) {
      u.uCameraNear.value = this.camera.near;
      u.uCameraFar.value = this.camera.far;
    }

    const origin = spotlightInfo?.origin || FALLBACK_ORIGIN;
    const target = spotlightInfo?.target || FALLBACK_TARGET;
    const len = Math.max(0.5, origin.distanceTo(target));
    const radius = Math.max(0.25, spotlightInfo?.radius ?? 1.38);

    this._axis.subVectors(target, origin).divideScalar(len);
    const refUp = Math.abs(this._axis.y) > 0.98 ? UP_X : UP_Y;
    this._right.crossVectors(refUp, this._axis).normalize();
    this._up.crossVectors(this._axis, this._right).normalize();

    u.uConeOrigin.value.copy(origin);
    u.uConeAxis.value.copy(this._axis);
    u.uConeRight.value.copy(this._right);
    u.uConeUp.value.copy(this._up);
    u.uConeLength.value = len;
    u.uConeRadius.value = radius;

    this.points.visible = true;
    return true;
  }

  dispose() {
    this.scene.remove(this.points);
    this.points.geometry.dispose();
    this._material.dispose();
  }
}
