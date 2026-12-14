import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { CachedGTAOPass } from './CachedGTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const CinemaFinishShader = {
  uniforms: {
    tDiffuse: { value: null },
    tBloom: { value: null },
    uDiffusion: { value: 0.05 },
    uHalation: { value: 0 },
    tSceneDepth: { value: null },
    uFlare: { value: new THREE.Vector4(0,0,0,0) },
    uAspect: { value: 1 },
    uTime: { value: 0 },
    uGlitch: { value: 0 },
    uSceneContrast: { value: 1.12 },
    uContrast: { value: 1.04 },
    uSaturation: { value: 1.24 },
    uTemperature: { value: 0.03 },
    uTint: { value: -0.01 },
    uShadows: { value: -0.025 },
    uHighlights: { value: 0.02 },
    uVignette: { value: 0.34 },
    uGrainIntensity: { value: 0.0045 },
    uChromaticAberration: { value: 0.0008 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tSceneDepth;
    uniform sampler2D tBloom;
    uniform float uDiffusion;
    uniform float uHalation;
    uniform vec4 uFlare;
    uniform float uAspect;
    uniform float uTime;
    uniform float uGlitch;
    uniform float uSceneContrast;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uTemperature;
    uniform float uTint;
    uniform float uShadows;
    uniform float uHighlights;
    uniform float uVignette;
    uniform float uGrainIntensity;
    uniform float uChromaticAberration;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    vec3 saturateInGamut(vec3 c, float amount) {
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      vec3 d = c - vec3(l);
      vec3 up = (vec3(1.0) - vec3(l)) / max(d, vec3(1e-5));
      vec3 dn = vec3(l) / max(-d, vec3(1e-5));
      float lim = min(min(min(up.x, up.y), up.z), min(min(dn.x, dn.y), dn.z));
      float chroma = max(max(abs(d.r), abs(d.g)), abs(d.b));
      float classBoost = mix(1.0, amount, smoothstep(0.025, 0.16, chroma));
      float k = min(classBoost, max(lim, 1.0));
      return vec3(l) + d * k;
    }

    void main() {
      vec2 uv = vUv;
      if (uGlitch > 0.001) {
        float gTick = floor(uTime * 26.0);
        float band = floor(uv.y * 38.0);
        float bandNoise = rand(vec2(band, gTick));
        if (bandNoise > 0.72) {
          uv.x += (rand(vec2(band * 1.7, gTick)) - 0.5) * uGlitch * 0.022;
        }
      }
      vec4 texel = texture2D(tDiffuse, uv);
      // Preserve true transparent alpha pixels when Transparent BG mode is active
      if (texel.a <= 0.004) {
        gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
        return;
      }

      vec2 centered = (vUv - 0.5) * vec2(1.45, 1.0);
      float radialDistSq = dot(centered, centered);

      if (uGlitch > 0.001) {
        float chroma = uGlitch * 0.0055;
        texel.r = texture2D(tDiffuse, clamp(uv + vec2(chroma, 0.0), 0.0, 1.0)).r;
        texel.b = texture2D(tDiffuse, clamp(uv - vec2(chroma, 0.0), 0.0, 1.0)).b;
        float scanline = step(0.82, fract(uv.y * 90.0 + uTime * 7.5)) * uGlitch * 0.09;
        texel.rgb += vec3(0.95, 0.45, 0.14) * scanline;
      } else if (uChromaticAberration > 0.00001) {
        vec2 caOffset = (uv - 0.5) * (radialDistSq * uChromaticAberration);
        texel.r = texture2D(tDiffuse, clamp(uv + caOffset, 0.0, 1.0)).r;
        texel.b = texture2D(tDiffuse, clamp(uv - caOffset, 0.0, 1.0)).b;
      }

      // Crisp neutral-white optical scatter follows only the filtered HDR highlights.
      if (uHalation > 0.001) {
        vec3 scattered = texture2D(tBloom, uv).rgb * uHalation;
        texel.rgb += scattered * vec3(0.08, 0.085, 0.095);
        // Wide-band lens scatter gently lifts the shadows around bright emitters.
        float veil = dot(scattered, vec3(0.2126, 0.7152, 0.0722));
        texel.rgb += vec3(veil * uDiffusion) / (1.0 + max(texel.rgb, vec3(0.0)));
      }
      // A lens artifact is occluded at its emitter, across the whole streak.
      if (uFlare.w > 0.001) {
        vec2 offset = (vUv - uFlare.xy) * vec2(uAspect, 1.);
        if (abs(offset.x) < 0.44 && abs(offset.y) < 0.20) {
          float depth = texture2D(tSceneDepth, uFlare.xy).r;
          float visibility = smoothstep(-0.00008, 0.00002, depth - uFlare.z);
          // The apparent streak contracts as the lamp turns away on either side.
          float axial = clamp(uFlare.w, 0., 1.);
          float streakWide = exp(-abs(offset.x) * mix(44., 15., axial) - abs(offset.y) * 155.);
          float streakCore = exp(-abs(offset.x) * mix(38., 13., axial) - abs(offset.y) * 320.);
          float streak = streakWide * 0.72 + streakCore * 0.48;
          float radius = length(offset);
          float halo = exp(-radius * 62.) + 0.22 * axial * exp(-radius * 24.);
          float taper = (1. - smoothstep(0.28, 0.44, abs(offset.x))) *
                        (1. - smoothstep(0.12, 0.20, abs(offset.y)));
          texel.rgb += visibility * uFlare.w * taper *
            (vec3(1.42, 1.46, 1.54) * halo + vec3(1.05, 1.09, 1.15) * streak);
        }
      }
      // Scene-referred contrast pivoted around 18% mid-grey before AgX tone mapping
      vec3 sc = max(texel.rgb, vec3(0.0));
      texel.rgb = pow(max(sc / 0.18, vec3(1e-6)), vec3(uSceneContrast)) * 0.18;

      // Combined AgX tone mapping + sRGB output transfer in the final pass (eliminates separate OutputPass)
      gl_FragColor = texel;
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      vec3 col = gl_FragColor.rgb;

      // White balance: warm/cool temperature & green/magenta tint
      col.r *= 1.0 + uTemperature * 0.22 + uTint * 0.08;
      col.g *= 1.0 - uTint * 0.14;
      col.b *= 1.0 - uTemperature * 0.22 + uTint * 0.08;

      // Filmic shadows & highlights sculpting (subtle split-tone studio grade)
      float luma0 = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float shadowMask = 1.0 - smoothstep(0.0, 0.48, luma0);
      float highMask = smoothstep(0.52, 1.0, luma0);
      // Cool-tinted shadow depth + warm highlight rolloff
      col += vec3(uShadows * 0.92, uShadows * 0.96, uShadows * 1.05) * shadowMask;
      col += vec3(uHighlights * 1.04, uHighlights * 1.0, uHighlights * 0.94) * highMask;

      // Split the midtones like a cool studio fill and a warm key. Keep
      // the black point, signage whites and emissive peaks neutral.
      float body = clamp(4.0 * luma0 * (1.0 - luma0), 0.0, 1.0);
      col += body * mix(vec3(-0.012, 0.002, 0.016),
                        vec3(0.016, 0.002, -0.012), smoothstep(0.24, 0.76, luma0));

      // Photographic contrast curve
      // Ease contrast toward both endpoints so dark upholstery and bright
      // paint retain detail after the display transform.
      vec3 bounded = clamp(col, 0.0, 1.0);
      col += (bounded - 0.5) * (uContrast - 1.0) * 4.0 * bounded * (1.0 - bounded);

      // Gamut-limited class-aware saturation (boosts vivid accents without tinting neutral surfaces)
      col = saturateInGamut(clamp(col, 0.0, 1.0), uSaturation);

      // Subtle optical lens vignette
      float vig = 1.0 - radialDistSq * uVignette;
      col *= clamp(vig, 0.55, 1.0);

      // Micro film grain (breaks sterile digital banding on white studio gradients)
      if (uGrainIntensity > 0.0001) {
        float n = rand(vUv * vec2(1440.0, 900.0) + fract(uTime * 17.3)) - 0.5;
        col += n * uGrainIntensity * (0.25 + 0.75 * body);
      }

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), texel.a);
    }
  `,
};

export function createPostProcessing(renderer, scene, camera, width, height, dpr, qualityOrLimited = false, mobile = false) {
  const quality = typeof qualityOrLimited === 'object' && qualityOrLimited !== null ? qualityOrLimited : null;
  const limitedGpu = Boolean(typeof qualityOrLimited === 'boolean' ? qualityOrLimited : quality?.tier === 'low');
  const msaaSamples = quality?.msaaSamples !== undefined
    ? (quality.msaaSamples > 0 && dpr > 1.25 ? Math.min(2, quality.msaaSamples) : quality.msaaSamples)
    : (mobile ? 0 : limitedGpu || dpr > 1.25 ? 2 : 4);
  const enableSubtleCA = quality?.enableSubtleCA ?? true;

  const renderTarget = new THREE.WebGLRenderTarget(
    Math.max(1, Math.floor(width * dpr)),
    Math.max(1, Math.floor(height * dpr)),
    {
      type: THREE.HalfFloatType,
      resolveDepthBuffer: false,
      samples: msaaSamples,
    },
  );

  const composer = new EffectComposer(renderer, renderTarget);
  // RenderPass writes to rt2; AO writes to rt1; bloom stays on rt1 and the
  // final pass writes to screen. Two swaps restore that arrangement each frame.
  // Only the geometry pass needs MSAA, not the fullscreen AO/bloom composites.
  composer.renderTarget1.samples = 0;
  composer.renderTarget1.depthBuffer = false;
  // Supply physical pixels once, including during adaptive-resolution changes.
  composer.setPixelRatio(1);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // Ground-Truth Ambient Occlusion at scaled resolution (softly denoised AO upsamples cleanly while slashing pixel cost)
  const GTAO_SCALE = quality?.gtaoScale ?? (mobile ? 0.35 : limitedGpu ? 0.55 : 0.7);
  const gtaoPass = new CachedGTAOPass(
    scene,
    camera,
    Math.max(1, Math.round(width * dpr * GTAO_SCALE)),
    Math.max(1, Math.round(height * dpr * GTAO_SCALE)),
    {
      cameraEpsilon: quality?.gtaoCameraEpsilon ?? 0,
      cameraRefreshMs: quality?.cameraRefreshMs ?? 0,
    },
  );
  gtaoPass.gtaoRenderTarget.depthBuffer = false;
  gtaoPass.pdRenderTarget.depthBuffer = false;
  const origGtaoSetSize = gtaoPass.setSize.bind(gtaoPass);
  gtaoPass.setSize = (w, h) => {
    origGtaoSetSize(
      Math.max(1, Math.round(w * GTAO_SCALE)),
      Math.max(1, Math.round(h * GTAO_SCALE)),
    );
  };
  gtaoPass.blendIntensity = 0.72;
  gtaoPass.updateGtaoMaterial({
    radius: 0.24,
    distanceExponent: 1.8,
    thickness: 0.85,
    scale: 1.0,
    samples: quality?.gtaoSamples ?? (mobile ? 6 : 10),
    distanceFallOff: 1.0,
    screenSpaceRadius: false,
  });
  gtaoPass.updatePdMaterial({
    lumaPhi: 10,
    depthPhi: 2,
    normalPhi: 3,
    radius: 6,
    radiusExponent: 2,
    rings: 2,
    samples: quality?.gtaoPdSamples ?? (mobile ? 4 : 8),
  });
  composer.addPass(gtaoPass);

  // Live debuggable FX & Cinematic Color Grading settings
  const fxSettings = {
    bloomStrength: 0.075,
    bloomRadius: 0.56,
    bloomThreshold: 2.15,
    headlightGlow: 0.78,
    exposure: 0.96,
    sceneContrast: 1.12,
    contrast: 1.04,
    saturation: 1.24,
    temperature: 0.03,
    tint: -0.01,
    shadows: -0.028,
    highlights: 0.014,
    vignette: 0.34,
    grain: 0.0045,
    diffusion: 0.05,
    chromaticAberration: 0.0008,
  };

  // Ultra-subtle high-threshold bloom scaled to device tier
  const bloomScale = quality?.bloomScale ?? (mobile ? 0.25 : 0.5);
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(
      Math.max(1, Math.round(width * dpr * bloomScale)),
      Math.max(1, Math.round(height * dpr * bloomScale)),
    ),
    fxSettings.bloomStrength,
    fxSettings.bloomRadius,
    fxSettings.bloomThreshold,
  );
  // Bloom filters draw a single fullscreen triangle into each color target.
  for (const target of [bloomPass.renderTargetBright, ...bloomPass.renderTargetsHorizontal,
    ...bloomPass.renderTargetsVertical]) {
    target.depthBuffer = false;
  }
  const origBloomSetSize = bloomPass.setSize.bind(bloomPass);
  bloomPass.setSize = (w, h) => {
    origBloomSetSize(Math.max(1, Math.round(w * bloomScale)), Math.max(1, Math.round(h * bloomScale)));
  };
  composer.addPass(bloomPass);

  // Combined AgX tone mapping + sRGB transfer + cinematic color grading in one pass
  const finishPass = new ShaderPass(CinemaFinishShader);
  finishPass.uniforms.tBloom.value = bloomPass.renderTargetsHorizontal[0].texture;
  finishPass.uniforms.tSceneDepth.value = gtaoPass.depthTexture;
  finishPass.uniforms.uAspect.value = width / height;
  finishPass.material.toneMapped = true;
  composer.addPass(finishPass);

  let elapsed = 0;
  let lastSpotlightMix = -1;
  let baseGtaoIntensity = 0.72;
  let lastComposerWidth = Math.max(1, Math.floor(width * dpr));
  let lastComposerHeight = Math.max(1, Math.floor(height * dpr));

  const applyFxSettings = () => {
    renderer.toneMappingExposure = fxSettings.exposure;
    bloomPass.strength = fxSettings.bloomStrength;
    bloomPass.radius = fxSettings.bloomRadius;
    bloomPass.threshold = fxSettings.bloomThreshold;
    bloomPass.enabled = fxSettings.bloomStrength > 0.001;
    finishPass.uniforms.uDiffusion.value = fxSettings.diffusion;
    finishPass.uniforms.uHalation.value = Number(bloomPass.enabled);
    finishPass.uniforms.uSceneContrast.value = fxSettings.sceneContrast;
    finishPass.uniforms.uContrast.value = fxSettings.contrast;
    finishPass.uniforms.uSaturation.value = fxSettings.saturation;
    finishPass.uniforms.uTemperature.value = fxSettings.temperature;
    finishPass.uniforms.uTint.value = fxSettings.tint;
    finishPass.uniforms.uShadows.value = fxSettings.shadows;
    finishPass.uniforms.uHighlights.value = fxSettings.highlights;
    finishPass.uniforms.uVignette.value = fxSettings.vignette;
    finishPass.uniforms.uGrainIntensity.value = fxSettings.grain;
    finishPass.uniforms.uChromaticAberration.value = enableSubtleCA ? fxSettings.chromaticAberration : 0;
    lastSpotlightMix = -1;
  };
  applyFxSettings();

  return {
    flare: finishPass.uniforms.uFlare.value,
    depthTexture: gtaoPass.depthTexture,
    composer,
    gtaoPass,
    bloomPass,
    fxSettings,
    applyFxSettings,
    setGtaoBaseIntensity(val) {
      const next = THREE.MathUtils.clamp(val, 0.0, 1.5);
      if (Math.abs(next - baseGtaoIntensity) > 1e-4) {
        baseGtaoIntensity = next;
        lastSpotlightMix = -1;
      }
    },
    invalidateGeometry() { gtaoPass.invalidate(); },
    setGlitch(amount) {
      const next = Math.max(0, Math.min(1, amount));
      const changed = Math.abs(finishPass.uniforms.uGlitch.value - next) > 1e-4;
      finishPass.uniforms.uGlitch.value = next;
      return changed;
    },
    render(dt, spotlightMix = 0) {
      elapsed += dt;
      if (fxSettings.grain > 0.0001 || finishPass.uniforms.uGlitch.value > 0.001) {
        finishPass.uniforms.uTime.value = elapsed;
      }
      if (spotlightMix !== lastSpotlightMix) {
        lastSpotlightMix = spotlightMix;
        if (bloomPass.enabled) {
          bloomPass.strength = fxSettings.bloomStrength * (1 + spotlightMix * 0.35);
        }
        gtaoPass.blendIntensity = THREE.MathUtils.lerp(baseGtaoIntensity, 0.52, spotlightMix);
      }
      composer.render();
    },
    resize(w, h, nextDpr) {
      const nextAspect = w / h;
      if (finishPass.uniforms.uAspect.value !== nextAspect) {
        finishPass.uniforms.uAspect.value = nextAspect;
      }
      const nextW = Math.max(1, Math.floor(w * nextDpr));
      const nextH = Math.max(1, Math.floor(h * nextDpr));
      if (nextW !== lastComposerWidth || nextH !== lastComposerHeight) {
        lastComposerWidth = nextW;
        lastComposerHeight = nextH;
        composer.setSize(nextW, nextH);
      }
    },
    dispose() {
      gtaoPass.dispose();
      bloomPass.dispose();
      finishPass.dispose();
      renderTarget.dispose();
      composer.dispose();
    },
  };
}
