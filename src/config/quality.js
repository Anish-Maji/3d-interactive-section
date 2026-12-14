const WEAK_GPU_PATTERN =
  /swiftshader|llvmpipe|software|adreno\s*\(tm\)\s*[345]\d\d|mali-[gt][0-9]{2}\b|mali-4|powervr|intel.*(?:hd|uhd)\s*(?:graphics|5\d\d|6\d\d)/i;

const INTEGRATED_GPU_PATTERN = /intel|iris|apple\s*gpu|adreno|mali/i;

export const QUALITY_PRESETS = {
  high: {
    tier: 'high',
    maxDpr: 1.5,
    minDpr: 0.9,
    pixelBudget: Infinity,
    msaaSamples: 2,
    keyShadowSize: 2048,
    spotShadowSize: 1024,
    shadowBlurSamples: 8,
    gtaoScale: 0.7,
    gtaoSamples: 10,
    gtaoPdSamples: 8,
    gtaoCameraEpsilon: 1e-5,
    cameraRefreshMs: 32,
    bloomScale: 0.5,
    mirrorSize: 384,
    mirrorMoveTolerance: 1.0,
    pauseReflectorOnMorph: false,
    morphReflectorInterval: 3,
    morphCubesPerProduct: 90,
    morphSparksPerProduct: 54,
    morphCubeScaleBoost: 1.0,
    outlineDirs: 16,
    enableSubtleCA: true,
    maxAnisotropy: 8,
  },
  medium: {
    tier: 'medium',
    maxDpr: 1.5,
    minDpr: 0.85,
    pixelBudget: 950_000,
    msaaSamples: 0,
    keyShadowSize: 1024,
    spotShadowSize: 512,
    shadowBlurSamples: 4,
    gtaoScale: 0.4,
    gtaoSamples: 6,
    gtaoPdSamples: 4,
    gtaoCameraEpsilon: 1.5e-3,
    cameraRefreshMs: 55,
    bloomScale: 0.25,
    mirrorSize: 256,
    mirrorMoveTolerance: 1.75,
    pauseReflectorOnMorph: true,
    morphReflectorInterval: 0,
    morphCubesPerProduct: 56,
    morphSparksPerProduct: 32,
    morphCubeScaleBoost: 1.12,
    outlineDirs: 12,
    enableSubtleCA: true,
    maxAnisotropy: 4,
  },
  low: {
    tier: 'low',
    maxDpr: 1.2,
    minDpr: 0.75,
    pixelBudget: 620_000,
    msaaSamples: 0,
    keyShadowSize: 512,
    spotShadowSize: 512,
    shadowBlurSamples: 3,
    gtaoScale: 0.32,
    gtaoSamples: 4,
    gtaoPdSamples: 4,
    gtaoCameraEpsilon: 2.5e-3,
    cameraRefreshMs: 75,
    bloomScale: 0.25,
    mirrorSize: 192,
    mirrorMoveTolerance: 2.2,
    pauseReflectorOnMorph: true,
    morphReflectorInterval: 0,
    morphCubesPerProduct: 40,
    morphSparksPerProduct: 24,
    morphCubeScaleBoost: 1.2,
    outlineDirs: 12,
    enableSubtleCA: false,
    maxAnisotropy: 2,
  },
};

/**
 * Resolves the rendering quality preset from device and WebGL capabilities
 * so desktop, mobile, and low-end GPUs stay smooth while preserving fidelity.
 */
export function resolveQualityTier({
  mobile = false,
  limitedGpu = false,
  rendererName = '',
  maxTextureSize = 8192,
} = {}) {
  const gpu = String(rendererName || '');
  const isWeakGpu = WEAK_GPU_PATTERN.test(gpu);
  const isIntegrated = INTEGRATED_GPU_PATTERN.test(gpu);

  let tier = 'high';
  if (limitedGpu || isWeakGpu || maxTextureSize < 4096) {
    tier = 'low';
  } else if (mobile || isIntegrated) {
    tier = 'medium';
  }

  return { ...QUALITY_PRESETS[tier] };
}
