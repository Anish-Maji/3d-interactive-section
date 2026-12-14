import { installTilt } from './interaction/tilt.js';
import * as THREE from 'three';
import './styles/main.css';
import {
  DEFAULT_PROFILE_ID,
  LAYOUT_PROFILES,
  PRODUCT_BY_ID,
  PRODUCTS,
  STAGE_CONFIG,
} from './config/products.js';
import { resolveQualityTier } from './config/quality.js';
import { createStage } from './scene/createStage.js';
import { createLighting } from './scene/createLighting.js';
import { createPostProcessing } from './scene/createPostProcessing.js';
import { loadModels } from './scene/loadModels.js';
import { SilhouetteOutline } from './scene/SilhouetteOutline.js';
import { DigitalConstructEffect } from './scene/DigitalConstructEffect.js';
import { GenerationMorphEffect } from './scene/GenerationMorphEffect.js';
import { StudioParticles } from './scene/StudioParticles.js';
import { TagHologramRenderer } from './scene/TagHologramRenderer.js';
import { InteractionManager } from './interaction/InteractionManager.js';
import { CursorLoader } from './ui/CursorLoader.js';
import { TagOverlay } from './ui/TagOverlay.js';

export async function createBaazEcosystemStage(container, options = {}) {
  const config = {
    demoMode: STAGE_CONFIG.demoMode,
    routes: {},
    onNavigate: null,
    ...options,
  };

  const hasDebugParam = new URLSearchParams(location.search).has('debug');
  container.classList.toggle('show-debug', hasDebugParam);

  // Loading UI
  const loadingOverlay = document.createElement('div');
  loadingOverlay.className = 'baaz-loading-overlay';
  loadingOverlay.innerHTML = `
    <div class="baaz-loading-label">LOADING BAAZ ECOSYSTEM</div>
    <div class="baaz-loading-bar-track">
      <div class="baaz-loading-bar-fill"></div>
    </div>
  `;
  container.appendChild(loadingOverlay);
  const progressFill = loadingOverlay.querySelector('.baaz-loading-bar-fill');

  // Top Basement Grotesque hero headings + Generation 1.0/2.0 switcher pill
  const heroHeader = document.createElement('header');
  heroHeader.className = 'baaz-hero-header';
  heroHeader.innerHTML = `
    <span class="baaz-hero-badge">BUILT FOR INDIA'S GROWING GIG ECONOMY</span>
    <h1 class="baaz-hero-title"><span>BAAZ</span> INFRASTRUCTURE</h1>
    <div class="baaz-gen-switch" role="group" aria-label="Ecosystem generation">
      <button type="button" class="baaz-gen-btn" data-gen="1.0">GEN 1.0</button>
      <button type="button" class="baaz-gen-btn is-active" data-gen="2.0">GEN 2.0</button>
      <span class="baaz-gen-hint">[G]</span>
    </div>
  `;
  container.appendChild(heroHeader);
  const genSwitch = heroHeader.querySelector('.baaz-gen-switch');
  const genButtons = Array.from(heroHeader.querySelectorAll('.baaz-gen-btn'));
  for (const evtName of ['pointerdown', 'pointermove', 'pointerup']) {
    genSwitch.addEventListener(evtName, (evt) => evt.stopPropagation());
  }

  // Floating Center-Stage interaction prompts
  const centerPrompts = document.createElement('div');
  centerPrompts.className = 'baaz-center-prompts';
  const touchPrompts = matchMedia('(pointer: coarse)').matches;
  centerPrompts.inert = true;
  centerPrompts.innerHTML = `
    <span class="baaz-prompt-item"><span class="baaz-prompt-key">↔ DRAG</span> ${touchPrompts ? "ROTATE" : "ROTATE PRODUCT"}</span>
    <span class="baaz-prompt-sep"></span>
    <span class="baaz-prompt-item"><span class="baaz-prompt-key">${touchPrompts ? "TAP" : "CLICK HERO"}</span> VISIT PAGE</span>
    <span class="baaz-prompt-sep"></span>
    <button type="button" class="baaz-prompt-exit-btn">${touchPrompts ? "EXIT" : "CLICK OUTSIDE / [ESC] TO EXIT"}</button>
  `;
  container.appendChild(centerPrompts);
  for (const evtName of ['pointerdown', 'pointermove', 'pointerup']) {
    centerPrompts.addEventListener(evtName, (evt) => evt.stopPropagation());
  }

  // Reconfirmation modal for navigating to a product page
  const confirmBackdrop = document.createElement('div');
  confirmBackdrop.className = 'baaz-confirm-backdrop';
  confirmBackdrop.innerHTML = `
    <div class="baaz-confirm-card" role="dialog" aria-modal="true">
      <span class="baaz-confirm-eyebrow">CONFIRM NAVIGATION</span>
      <h2 class="baaz-confirm-title"></h2>
      <p class="baaz-confirm-desc"></p>
      <div class="baaz-confirm-actions">
        <button type="button" class="baaz-confirm-btn" data-confirm="cancel">STAY HERE</button>
        <button type="button" class="baaz-confirm-btn baaz-confirm-btn--primary" data-confirm="go">GO TO PAGE →</button>
      </div>
    </div>
  `;
  container.appendChild(confirmBackdrop);
  for (const evtName of ['pointerdown', 'pointermove', 'pointerup']) {
    confirmBackdrop.addEventListener(evtName, (evt) => evt.stopPropagation());
  }

  const confirmTitleEl = confirmBackdrop.querySelector('.baaz-confirm-title');
  const confirmDescEl = confirmBackdrop.querySelector('.baaz-confirm-desc');
  const confirmCancelBtn = confirmBackdrop.querySelector('[data-confirm="cancel"]');
  const confirmGoBtn = confirmBackdrop.querySelector('[data-confirm="go"]');

  // Navigation preview toast (used when demoMode = true)
  const navToast = document.createElement('div');
  navToast.className = 'baaz-nav-toast';
  navToast.innerHTML = `
    <span class="baaz-nav-toast-dot"></span>
    <span class="baaz-nav-toast-text"></span>
    <button type="button" class="baaz-nav-toast-close" aria-label="Close notification">×</button>
  `;
  container.appendChild(navToast);
  const navToastText = navToast.querySelector('.baaz-nav-toast-text');
  const navToastClose = navToast.querySelector('.baaz-nav-toast-close');
  let toastTimer = null;

  navToastClose.addEventListener('click', (evt) => {
    evt.stopPropagation();
    navToast.classList.remove('is-visible');
  });

  const handleProductSelect = (productId) => {
    const product = PRODUCT_BY_ID[productId];
    if (!product) return;

    const targetUrl = config.routes[productId] || product.url;
    if (typeof config.onNavigate === 'function') {
      config.onNavigate(product, targetUrl);
      return;
    }

    if (!config.demoMode) {
      window.location.href = targetUrl;
      return;
    }

    navToastText.textContent = `REDIRECT → ${product.title} (${targetUrl})`;
    navToast.classList.add('is-visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      navToast.classList.remove('is-visible');
    }, 3600);
  };

  let pendingConfirmId = null;
  let interaction = null;

  const openConfirmModal = (productId) => {
    if (targetGeneration === '1.0') return;
    const product = PRODUCT_BY_ID[productId];
    if (!product) return;
    const targetUrl = config.routes[productId] || product.url;
    pendingConfirmId = productId;
    confirmTitleEl.textContent = `EXPLORE ${product.title}?`;
    confirmDescEl.textContent = `Open the ${product.title} page (${targetUrl}) or stay here to keep inspecting in 3D.`;
    confirmBackdrop.classList.add('is-open');
    interaction?.setModalOpen(true);
    wakeLoop();
  };

  const closeConfirmModal = () => {
    pendingConfirmId = null;
    confirmBackdrop.classList.remove('is-open');
    interaction?.setModalOpen(false);
    wakeLoop();
  };

  confirmCancelBtn.addEventListener('click', () => closeConfirmModal());
  confirmBackdrop.addEventListener('click', (evt) => {
    if (evt.target === confirmBackdrop) closeConfirmModal();
  });
  confirmGoBtn.addEventListener('click', () => {
    const targetId = pendingConfirmId;
    closeConfirmModal();
    if (targetId) handleProductSelect(targetId);
  });

  const onModalKeyDown = (evt) => {
    if (evt.key === 'Escape' && pendingConfirmId) {
      closeConfirmModal();
    }
  };
  window.addEventListener('keydown', onModalKeyDown);

  // Renderer & Scene
  const limitedGpu = navigator.deviceMemory <= 4 || navigator.hardwareConcurrency <= 4;
  const mobile = matchMedia('(pointer: coarse)').matches;
  const portrait = matchMedia('(orientation: portrait) and (max-width: 1024px)');
  const width = Math.max(1, container.clientWidth);
  const height = Math.max(1, container.clientHeight);

  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    depth: false, // Geometry uses offscreen depth. The canvas receives fullscreen composites.
    alpha: true,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
  });

  let rendererName = '';
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      rendererName = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    }
  } catch {
    rendererName = '';
  }

  const quality = resolveQualityTier({
    mobile,
    limitedGpu,
    rendererName,
    maxTextureSize: renderer.capabilities.maxTextureSize,
  });

  const maxDpr = quality.maxDpr;
  let motionDpr = maxDpr;
  const pixelRatio = (w, h) => {
    const budgetDpr = Number.isFinite(quality.pixelBudget)
      ? Math.sqrt(quality.pixelBudget / Math.max(1, w * h))
      : Infinity;
    return Math.max(
      quality.minDpr,
      Math.min(window.devicePixelRatio || 1, motionDpr, budgetDpr),
    );
  };
  const dpr = pixelRatio(width, height);

  renderer.setPixelRatio(dpr);
  renderer.setSize(width, height);
  renderer.setClearColor(0x000000, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.shadowMap.autoUpdate = false;
  container.appendChild(renderer.domElement);

  const vignette = document.createElement('div');
  vignette.className = 'baaz-vignette';
  vignette.setAttribute('aria-hidden', 'true');
  container.appendChild(vignette);

  const scene = new THREE.Scene();
  // All scene passes consume the same pose, including the floor reflection.
  scene.matrixWorldAutoUpdate = false;

  const cameraSettings = {
    camY: STAGE_CONFIG.camera.basePosition[1],
    camZ: STAGE_CONFIG.camera.basePosition[2],
    fov: STAGE_CONFIG.camera.fov,
    shiftY: STAGE_CONFIG.camera.viewShiftYFraction,
  };

  const camera = new THREE.PerspectiveCamera(cameraSettings.fov, width / height, 0.1, 60);
  const baseCamPos = new THREE.Vector3(0, cameraSettings.camY, cameraSettings.camZ);
  const orbitAnchor = new THREE.Vector3(...STAGE_CONFIG.camera.orbitAnchor);
  camera.position.copy(baseCamPos);
  camera.lookAt(orbitAnchor);

  const stage = createStage(scene, quality);
  const lighting = createLighting(scene, renderer, quality);
  const postProcessing = createPostProcessing(renderer, scene, camera, width, height, dpr, quality, mobile);
  const outline = new SilhouetteOutline(width, height, dpr, quality.outlineDirs);
  const studioParticles = new StudioParticles(scene, { depthTexture: postProcessing.depthTexture, camera });

  const [, models] = await Promise.all([
    lighting.ready,
    loadModels(scene, renderer, (fraction) => {
      progressFill.style.width = `${Math.round(fraction * 100)}%`;
    }, quality),
  ]);

  models.bindStudioEnvironment();
  stage.bindStudioEnvironment();

  // Capture per-product home transforms for smooth Center Stage choreography
  const backRowSlots = [
      [-2.35, 0.0, -3.45],
      [0.0, 0.0, -3.65],
      [2.35, 0.0, -3.45],
    ];
    const retreatSlotMap = new Map();
  let retreatHero;
  const homeTransforms = new Map();
  const syncHomeTransform = (id) => {
    const entry = models.entries[id];
    if (!entry) return;
    retreatHero = undefined;
    homeTransforms.set(id, {
      position: entry.group.position.clone(),
      rotationY: entry.group.rotation.y,
      scale: entry.group.scale.x,
    });
  };

  const DEG = Math.PI / 180;
  const applyProfile = (profileId, updateView = true) => {
    const prof = LAYOUT_PROFILES[profileId];
    if (!prof) return;

    // Camera & Backdrop
    cameraSettings.camY = prof.camera.basePosition[1];
    cameraSettings.camZ = prof.camera.basePosition[2];
    cameraSettings.fov = prof.camera.fov;
    cameraSettings.shiftY = prof.camera.viewShiftYFraction;
    Object.assign(stage.backdropSettings, prof.backdrop);
    stage.applyBackdrop();

    // Main products first, then attach horizontal battery in world coordinates as child of main battery
    for (const id of ['scooter', 'swapStation', 'battery']) {
      const pDef = prof[id];
      const entry = models.entries[id];
      if (!pDef || !entry) continue;
      entry.group.position.set(...pDef.position);
      entry.group.rotation.set(
        pDef.rotationDeg[0] * DEG,
        pDef.rotationDeg[1] * DEG,
        pDef.rotationDeg[2] * DEG,
      );
      entry.group.scale.setScalar(pDef.scale ?? 1);
      syncHomeTransform(id);
    }

    const hDef = prof.batteryHoriz;
    const hEntry = models.entries.batteryHoriz;
    const bEntry = models.entries.battery;
    if (hDef && hEntry && bEntry) {
      models.productsGroup.attach(hEntry.group);
      hEntry.group.position.set(...hDef.position);
      hEntry.group.rotation.set(
        hDef.rotationDeg[0] * DEG,
        hDef.rotationDeg[1] * DEG,
        hDef.rotationDeg[2] * DEG,
      );
      hEntry.group.scale.setScalar(hDef.scale ?? 1);
      hEntry.group.userData.profileVisible = Boolean(hDef.visible);
      hEntry.group.visible = Boolean(hDef.visible);
      bEntry.group.updateMatrixWorld(true);
      hEntry.group.updateMatrixWorld(true);
      bEntry.group.attach(hEntry.group);
      syncHomeTransform('batteryHoriz');
      models.updateBatterySlidePath();
    }

    // Hawkeye sub-parts (laptop + phone stand)
    const phoneEntry = models.entries.phone;
    if (phoneEntry?.subParts) {
      if (prof.hawkeyeLaptop && phoneEntry.subParts.laptop) {
        phoneEntry.subParts.laptop.position.set(...prof.hawkeyeLaptop.position);
        phoneEntry.subParts.laptop.rotation.set(
          prof.hawkeyeLaptop.rotationDeg[0] * DEG,
          prof.hawkeyeLaptop.rotationDeg[1] * DEG,
          prof.hawkeyeLaptop.rotationDeg[2] * DEG,
        );
        phoneEntry.subParts.laptop.scale.setScalar(prof.hawkeyeLaptop.scale ?? 1);
      }
      if (prof.hawkeyePhone && phoneEntry.subParts.phone) {
        phoneEntry.subParts.phone.position.set(...prof.hawkeyePhone.position);
        phoneEntry.subParts.phone.rotation.set(
          prof.hawkeyePhone.rotationDeg[0] * DEG,
          prof.hawkeyePhone.rotationDeg[1] * DEG,
          prof.hawkeyePhone.rotationDeg[2] * DEG,
        );
        phoneEntry.subParts.phone.scale.setScalar(prof.hawkeyePhone.scale ?? 1);
      }
      phoneEntry.syncBounds?.();
      syncHomeTransform('phone');
    }

    if (updateView) {
      updateViewportSize();
    }
    lighting.invalidateShadows();
    postProcessing.invalidateGeometry();
    outline.invalidateGeometry();
  };

  for (const p of PRODUCTS) syncHomeTransform(p.id);
  syncHomeTransform('batteryHoriz');
  applyProfile(DEFAULT_PROFILE_ID, false);

  // Render initial shadow map cleanly once all models are loaded
  lighting.invalidateShadows();

  // Highlight scooter, swap station, and battery (which now parents horizontal battery too!) in HAWKEYE hover state
  const digitalConstructTargets = [
    models.entries.scooter,
    models.entries.swapStation,
    models.entries.battery,
  ].filter(Boolean);
  const digitalConstruct = new DigitalConstructEffect(digitalConstructTargets);
  const tagHolograms = models.withScooterUpright(() => new TagHologramRenderer(models.entries));
  const morphEffect = new GenerationMorphEffect(scene, models, quality);

  let activeGeneration = '2.0';
  let targetGeneration = '2.0';
  let gen1Mix = 0;
  let v1Ready = false;
  let v1Loading = false;
  let v1PreloadUrgent = false;
  let v1PreloadPromise = null;

  const gen1Settings = {
    whiteColor: '#eef1f6',
    whiteRoughness: 0.18,
    amberColor: '#ffac00',
    doorColor: '#050608',
    doorRoughness: 0.62,
    doorBumpScale: 0.18,
    batteryColor: '#aeb6c4',
    batteryRoughness: 0.48,
    peelScale: 0.06,
    wallColor: '#adb7c6',
    floorColor: '#9ea9b9',
    plinthColor: '#dde2ea',
    envIntensity: 0.42,
    keyIntensity: 3.15,
    gtaoIntensity: 0.86,
    scooterScale: 1.0,
    swapScale: 1.0,
    batteryScale: 1.0,
  };
  models.applyGen1Settings(gen1Settings);

  const updateGenButtons = () => {
    for (const btn of genButtons) {
      btn.classList.toggle('is-active', btn.dataset.gen === targetGeneration);
    }
    genSwitch.classList.toggle('is-loading', v1Loading && targetGeneration === '1.0');
  };

  const preloadV1Assets = async () => {
    if (v1Ready) return true;
    if (v1PreloadPromise) return v1PreloadPromise;

    v1Loading = true;
    updateGenButtons();
    v1PreloadPromise = (async () => {
      try {
        await models.ensureV1Loaded(morphEffect);
        if (isDestroyed) return false;
        debugMenu?.refreshV1Targets();
        const v1Roots = [];
        for (const id of ['scooter', 'swapStation', 'battery']) {
          const v1 = models.entries[id]?.v1Root;
          if (v1) {
            digitalConstruct.attachRoot(v1);
            v1Roots.push(v1);
          }
        }
        scene.updateMatrixWorld();
        const v2MorphRoots = [
          models.entries.scooter?.v2Root,
          models.entries.swapStation?.v2Root,
          models.entries.battery?.v2Root,
          models.entries.batteryHoriz?.v2Root,
        ];
        // Time-slice V1 resting + morph clone compilation in background, accelerating if user requests Gen 1.0
        await morphEffect.compileMorphMaterials(
          renderer,
          camera,
          scene,
          v1Roots,
          v2MorphRoots,
          { isUrgent: () => v1PreloadUrgent || targetGeneration === '1.0' },
        );
        if (isDestroyed) return false;
        v1Ready = true;
        return true;
      } catch (err) {
        v1PreloadPromise = null;
        throw err;
      } finally {
        v1Loading = false;
        updateGenButtons();
      }
    })();
    return v1PreloadPromise;
  };

  const switchGeneration = async (nextGen) => {
    if (nextGen !== '1.0' && nextGen !== '2.0') return;
    if (nextGen === targetGeneration && !morphEffect.isActive) return;

    targetGeneration = nextGen;
    if (nextGen === '1.0') {
      if (pendingConfirmId) closeConfirmModal();
      interaction.exitCenterStage();
    }
    updateGenButtons();
    wakeLoop();

    if (nextGen === '1.0' && !v1Ready) {
      v1PreloadUrgent = true;
      await preloadV1Assets();
      if (targetGeneration !== '1.0' || isDestroyed) {
        if (quality.pauseReflectorOnMorph && !morphEffect.isActive) {
          stage.setReflectorPaused(false);
        }
        return;
      }
    }

    const fromGen = activeGeneration;
    if (fromGen === targetGeneration && !morphEffect.isActive) return;

    const snap = interaction.getSnapshot();
    interaction.enforceDragRotationLimits();
    tagOverlay.setGeneration(targetGeneration);
    models.setActiveGeneration(targetGeneration);
    if (quality.pauseReflectorOnMorph) {
      stage.setReflectorPaused(true);
    }
    morphEffect.startTransition(fromGen, targetGeneration, {
      isCenterStage: snap.isCenterStage,
      activeId: snap.activeId,
      onComplete: (finalGen) => {
        activeGeneration = finalGen;
        models.setActiveGeneration(finalGen);
        if (quality.pauseReflectorOnMorph) {
          stage.setReflectorPaused(false);
        }
        outline.refreshSelection();
        lighting.invalidateShadows();
        postProcessing.invalidateGeometry();
        outline.invalidateGeometry();
        stage.markReflectorDirty();
        wakeLoop();
      },
    });
    outline.refreshSelection();
    lighting.invalidateShadows();
    postProcessing.invalidateGeometry();
    outline.invalidateGeometry();
    if (!quality.pauseReflectorOnMorph) {
      stage.markReflectorDirty();
    }
    wakeLoop();
  };

  for (const btn of genButtons) {
    btn.addEventListener('click', (evt) => {
      evt.stopPropagation();
      switchGeneration(btn.dataset.gen);
    });
  }

  const onGenKeyDown = (evt) => {
    if (evt.repeat || evt.metaKey || evt.ctrlKey || evt.altKey) return;
    const tag = evt.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (pendingConfirmId || interaction?.isModalOpen) return;
    if (evt.key === 'g' || evt.key === 'G') {
      switchGeneration(targetGeneration === '2.0' ? '1.0' : '2.0');
    }
  };
  window.addEventListener('keydown', onGenKeyDown);

  interaction = new InteractionManager({
    domElement: renderer.domElement,
    camera,
    productsGroup: models.productsGroup,
    hitProxies: models.hitProxies,
    onSelect: handleProductSelect,
    onConfirmRequest: openConfirmModal,
    isCenterStageDisabled: () => targetGeneration === '1.0',
    getDragRotationLimits: ({ activeId }) =>
      activeId === 'swapStation' && targetGeneration === '1.0'
        ? [-Math.PI * 0.36, Math.PI * 0.36]
        : null,
  });

  const removeTilt = mobile ? installTilt(container, interaction, wakeLoop) : null;
  const promptExitBtn = centerPrompts.querySelector('.baaz-prompt-exit-btn');
  promptExitBtn.addEventListener('click', () => {
    interaction.exitCenterStage();
  });

  const cursorLoader = new CursorLoader(container);
  const benchmark = import.meta.env.DEV && new URLSearchParams(location.search).has('benchmark')
    ? (await import('./dev/benchmark.js')).createBenchmark(renderer, interaction, container)
    : null;
  const tagOverlay = new TagOverlay(container, models.entries, (productId) => {
    if (targetGeneration === '1.0') return;
    if (portrait.matches) {
      if (interaction.activeId === productId && (interaction.getSnapshot().isCenterStage || interaction.stickySpotlight)) {
        openConfirmModal(productId);
      } else {
        interaction.inspectProduct(productId);
      }
      wakeLoop();
      return;
    }
    const cfg = PRODUCT_BY_ID[productId];
    if (cfg?.centerStageEnabled) {
      openConfirmModal(productId);
    } else {
      handleProductSelect(productId);
    }
  });

  // Spherical orbital coordinates strictly around platform center (0, 0, 0)
  const baseOffset = baseCamPos.clone().sub(orbitAnchor);
  const baseSpherical = new THREE.Spherical().setFromVector3(baseOffset);
  const orbitSpherical = new THREE.Spherical();
  const orbitCartesian = new THREE.Vector3();

  // Loop & idle-sleep state (declared before updateViewportSize/debug callbacks that call wakeLoop)
  let isVisible = true;
  let isTabVisible = document.visibilityState !== 'hidden';
  let contextLost = false;
  let rafId = null;
  let inFrame = false;
  let wasIdleFrame = true;
  let lastTime = performance.now();
  let lastDprAdjustAt = 0;
  let slowFrames = 0;
  let fastFrames = 0;
  let settleFramesLeft = 10;
  let prevSpotlightMix = 0;
  let forceDraw = true;
  let lastDrawnMix, lastOutlineOpacity, lastOutlineId;
  const lastView = new THREE.Matrix4();

  function startLoop() {
    if (!inFrame && rafId === null && isVisible && isTabVisible && !contextLost && typeof renderFrame === 'function') {
      slowFrames = 0;
      fastFrames = 0;
      wasIdleFrame = true;
      lastTime = performance.now();
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function wakeLoop() {
    forceDraw = true;
    settleFramesLeft = 10;
    startLoop();
  }

  // Responsive framing with view offset so orbit anchor remains strictly platform center (0, 0, 0)
  let renderWidth = width, renderHeight = height, renderDpr = dpr;
  let responsiveZOffset = 0;
  const updateViewportSize = () => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    const currentDpr = pixelRatio(w, h);
    const aspect = w / h;

    // Keep the full lineup within the horizontal field of view on narrow screens.
    const halfFov = THREE.MathUtils.degToRad(cameraSettings.fov / 2);
    const fitDistance = 2.9 / (aspect * Math.tan(halfFov)) + 1.2;
    responsiveZOffset = Math.max(0, (1.38 - aspect) * 4.8, fitDistance - cameraSettings.camZ);

    camera.fov = cameraSettings.fov;
    camera.aspect = aspect;
    const offsetY = Math.round(h * (cameraSettings.shiftY + (portrait.matches ? 0.22 : 0)));
    camera.setViewOffset(w, h, 0, offsetY, w, h);
    camera.updateProjectionMatrix();

    baseCamPos.set(0, cameraSettings.camY, cameraSettings.camZ);
    baseOffset.copy(baseCamPos).sub(orbitAnchor);
    baseSpherical.setFromVector3(baseOffset);

    if (renderWidth !== w || renderHeight !== h || renderDpr !== currentDpr) {
      if (renderDpr !== currentDpr) renderer.setPixelRatio(currentDpr);
      renderer.setSize(w, h);
      postProcessing.resize(w, h, currentDpr);
      outline.resize(w, h, currentDpr);
      renderWidth = w;
      renderHeight = h;
      renderDpr = currentDpr;
    }
    studioParticles.setResolution(Math.max(1, Math.floor(w * currentDpr)), Math.max(1, Math.floor(h * currentDpr)));
    stage.markReflectorDirty();
    wakeLoop();
  };

  let isTransparentBg = false;
  let debugMenu = null;
  let debugMenuPromise = null;
  let openDebugOnLoad = false;
  let isDestroyed = false;

  const loadDebugMenu = async (openImmediately = false) => {
    if (openImmediately) {
      openDebugOnLoad = true;
      container.classList.add('show-debug');
    }
    if (debugMenu) {
      if (openImmediately) debugMenu.toggle(true);
      return debugMenu;
    }
    if (!debugMenuPromise) {
      debugMenuPromise = import('./ui/DebugMenu.js')
        .then(({ DebugMenu }) => {
          if (isDestroyed) return null;
          const menu = new DebugMenu(
            container,
            models.entries,
            cameraSettings,
            stage.backdropSettings,
            postProcessing.fxSettings,
            outline.settings,
            LAYOUT_PROFILES,
            DEFAULT_PROFILE_ID,
            {
              onTransformChange: (changedId) => {
                if (changedId === 'phone') {
                  models.entries.phone?.syncBounds?.();
                }
                syncHomeTransform(changedId);
                if (changedId === 'battery' || changedId === 'batteryHoriz') models.updateBatterySlidePath();
                lighting.invalidateShadows();
                postProcessing.invalidateGeometry();
                outline.invalidateGeometry();
                stage.markReflectorDirty();
                wakeLoop();
              },
              onCameraChange: () => {
                updateViewportSize();
              },
              onBackdropChange: () => {
                stage.applyBackdrop();
                lighting.invalidateShadows();
                postProcessing.invalidateGeometry();
                wakeLoop();
              },
              onFxChange: () => {
                postProcessing.applyFxSettings();
                wakeLoop();
              },
              onOutlineChange: () => {
                outline.applySettings();
                wakeLoop();
              },
              onProfileChange: (nextProfileId) => {
                interaction.exitCenterStage();
                applyProfile(nextProfileId, true);
                wakeLoop();
              },
              onToggleUI: (hidden) => {
                container.classList.toggle('is-ui-hidden', hidden);
                wakeLoop();
              },
              onToggleTransparentBg: (enabled) => {
                isTransparentBg = Boolean(enabled);
                stage.setTransparentMode(isTransparentBg);
                postProcessing.invalidateGeometry();
                lighting.setTransparentBg(isTransparentBg);
                renderer.setClearColor(0x000000, isTransparentBg ? 0 : 1);
                container.classList.toggle('is-transparent-bg', isTransparentBg);
                wakeLoop();
              },
              onScreenshot: () => {
                if (isTransparentBg) {
                  renderer.setClearColor(0x000000, 0);
                  renderer.clear(true, true, true);
                }
                scene.updateMatrixWorld();
                postProcessing.render(0, lighting.spotlightMix);
                outline.render(renderer, scene, camera);
                const link = document.createElement('a');
                link.download = `baaz-stage-${Date.now()}.png`;
                link.href = renderer.domElement.toDataURL('image/png');
                link.click();
                wakeLoop();
              },
              onToggleParticles: (enabled) => {
                studioParticles.setEnabled(enabled);
                wakeLoop();
              },
              onEnsureV1: () => preloadV1Assets(),
              onV1TransformChange: () => {
                lighting.invalidateShadows();
                postProcessing.invalidateGeometry();
                stage.markReflectorDirty();
                wakeLoop();
              },
              gen1Settings,
              onGen1Change: () => {
                models.applyGen1Settings(gen1Settings);
                stage.setGen1Backdrop(gen1Mix, gen1Settings);
                lighting.setGen1Lighting(gen1Mix, gen1Settings);
                postProcessing.setGtaoBaseIntensity(
                  THREE.MathUtils.lerp(0.72, gen1Settings.gtaoIntensity, gen1Mix),
                );
                lighting.invalidateShadows();
                postProcessing.invalidateGeometry();
                stage.markReflectorDirty();
                wakeLoop();
              },
            },
          );
          debugMenu = menu;
          if (openDebugOnLoad) {
            menu.toggle(true);
            openDebugOnLoad = false;
          }
          return menu;
        })
        .catch((err) => {
          debugMenuPromise = null;
          throw err;
        });
    }
    return debugMenuPromise;
  };

  const onDebugKeyDown = (evt) => {
    if (debugMenu || evt.repeat || evt.ctrlKey || evt.metaKey || evt.altKey) return;
    if (evt.key.toLowerCase() !== 'd') return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (debugMenuPromise) {
      openDebugOnLoad = !openDebugOnLoad;
      return;
    }
    loadDebugMenu(true).catch(() => {});
  };
  window.addEventListener('keydown', onDebugKeyDown);

  if (hasDebugParam) {
    loadDebugMenu(false).catch(() => {});
  }

  // Exercise the actual spotlight/shadow/slideCoverage pipelines behind the loading overlay.
  // Renderer.compileAsync alone does not prepare the VSM depth, blur, or companion dissolve shaders.
  scene.updateMatrixWorld();
  models.setBatterySlide(0.5);
  lighting.update(2, 'battery', models.entries.battery, true);
  stage.update(lighting.spotlightMix);
  scene.updateMatrixWorld();
  postProcessing.render(0, lighting.spotlightMix);
  models.setBatterySlide(0);
  lighting.update(2, null, null);
  stage.update(0);
  lighting.invalidateShadows();
  postProcessing.invalidateGeometry();
  updateViewportSize();

  const resizeObserver = new ResizeObserver(updateViewportSize);
  resizeObserver.observe(container);

  let batterySlide = 0;
  let currentFocusRadius = 0;
  let desiredFocusRadius = 0;
  const focusLookOffset = new THREE.Vector3();
  const desiredFocusLook = new THREE.Vector3();
  const currentLookAt = new THREE.Vector3();
  const retreatBounds = new THREE.Box3();
  const retreatRotation = new THREE.Matrix4();
  const tempTargetPos = new THREE.Vector3();
  const outlineTargets = [];
  const otherTargets = [];
  const hoverWallColor = new THREE.Color();
  const hoverPlinthColor = new THREE.Color();
  const gen1WallColor = new THREE.Color();
  const gen1PlinthColor = new THREE.Color();
  let lastIsDarkStage = null;
  let lastShowInspector = null;
  let lastIsPhonePrompt = null;
  let wasTransformMoving = false;
  let centerStageGtaoTick = 0;

  function renderFrame(now) {
    rafId = null;
    if (!isVisible || !isTabVisible || contextLost) return;

    const frameMs = now - lastTime;
    const isIdleResume = wasIdleFrame;
    wasIdleFrame = false;

    if (!isIdleResume && frameMs < 250) {
      slowFrames = frameMs > 34 ? slowFrames + 1 : 0;
      fastFrames = frameMs < 19 ? fastFrames + 1 : 0;
      const nativeCap = pixelRatio(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
      if (slowFrames >= 18 && motionDpr > quality.minDpr && now - lastDprAdjustAt > 2500) {
        motionDpr = Math.max(quality.minDpr, +(motionDpr - 0.15).toFixed(2));
        slowFrames = 0;
        lastDprAdjustAt = now;
        updateViewportSize();
      } else if (fastFrames >= 150 && motionDpr < maxDpr && now - lastDprAdjustAt > 4000) {
        motionDpr = Math.min(maxDpr, +(motionDpr + 0.15).toFixed(2));
        fastFrames = 0;
        lastDprAdjustAt = now;
        if (renderDpr < nativeCap) updateViewportSize();
      }
    }

    const dt = Math.min(0.05, Math.max(0.001, frameMs / 1000));
    lastTime = now;

    let isSceneBusy = false;
    inFrame = true;
    try {
      benchmark?.begin(now);
      const snapshot = interaction.update(dt);

      // Hover highlight active ONLY during base-state hover / HAWKEYE hover — OFF in Center Stage and during generation morph!
      outlineTargets.length = 0;
      otherTargets.length = 0;
      if (!morphEffect.isActive && snapshot.outlineId && !snapshot.isCenterStage) {
        const mainGrp = models.entries[snapshot.outlineId]?.group;
        if (mainGrp) outlineTargets.push(mainGrp);
        if (snapshot.outlineId === 'battery' && models.entries.batteryHoriz?.group?.visible) {
          outlineTargets.push(models.entries.batteryHoriz.group);
        }
        for (const p of PRODUCTS) {
          if (p.id === snapshot.outlineId) continue;
          const grp = models.entries[p.id]?.group;
          if (grp) otherTargets.push(grp);
        }
        if (snapshot.outlineId !== 'battery' && models.entries.batteryHoriz?.group?.visible) {
          otherTargets.push(models.entries.batteryHoriz.group);
        }
      }
      if (morphEffect.isActive) {
        outline.clearImmediate();
      } else {
        outline.setSelectedObject(outlineTargets, otherTargets);
        outline.update(dt);
      }

      // Center-Stage choreography: active hero glides to center + rotates; others line up cleanly ON the shadowed back edge of the plinth
      let transformMoved = false;
      const moveAlpha = 1 - Math.exp(-5.4 * dt);
      const rotAlpha = 1 - Math.exp(-9.0 * dt);

      // Back-row slots pushed further back into deep unlit shadow
      if (snapshot.isCenterStage && snapshot.activeId && retreatHero !== snapshot.activeId) {
        retreatHero = snapshot.activeId;
        const others = PRODUCTS.filter((p) => p.id !== snapshot.activeId).sort((a, b) => {
          const ax = homeTransforms.get(a.id)?.position.x ?? a.position[0];
          const bx = homeTransforms.get(b.id)?.position.x ?? b.position[0];
          return ax - bx;
        });
        others.forEach((p, i) => {
          retreatSlotMap.set(p.id, backRowSlots[i] || [0, -0.04, -3.6]);
        });
      }

      const TWO_PI = Math.PI * 2;
      for (const p of PRODUCTS) {
        const entry = models.entries[p.id];
        const home = homeTransforms.get(p.id);
        if (!entry || !home) continue;

        let targetScale = home.scale;
        let targetRotY = home.rotationY;
        const isHero = snapshot.isCenterStage && p.id === snapshot.activeId;

        if (snapshot.isCenterStage && snapshot.activeId) {
          if (isHero) {
            const csPos = p.centerStagePos || [0, 0, 0.35];
            tempTargetPos.set(csPos[0], csPos[1], csPos[2]);
            targetScale = home.scale * (p.centerStageScale ?? 1.1);
            // Face the headlamp toward camera at zero inspection rotation.
            targetRotY = (p.id === 'scooter' ? Math.PI / 2 : home.rotationY) + snapshot.dragRotationY;
          } else {
            const slot = retreatSlotMap.get(p.id) || [0, -0.04, -3.6];
            tempTargetPos.set(slot[0], slot[1], slot[2]);
            targetScale = home.scale * 0.9;
            if (entry.localBox) {
              retreatRotation.makeRotationY(targetRotY);
              retreatBounds.copy(entry.localBox).applyMatrix4(retreatRotation);
              tempTargetPos.x -= (retreatBounds.min.x + retreatBounds.max.x) * 0.5 * targetScale;
              tempTargetPos.z = Math.min(slot[2], -3.65 - retreatBounds.max.z * targetScale);
              const frontZ = entry.group.position.z + retreatBounds.max.z * targetScale;
              const offPlinth = 1 - THREE.MathUtils.smoothstep(frontZ, -3.6, -3.28);
              tempTargetPos.y = -0.18 * offPlinth - retreatBounds.min.y * targetScale;
            }
          }
        } else {
          tempTargetPos.copy(home.position);
        }

        const prevPosDist = entry.group.position.distanceToSquared(tempTargetPos);
        const prevScaleDiff = Math.abs(entry.group.scale.x - targetScale);

        if (prevPosDist > 1e-6) {
          entry.group.position.lerp(tempTargetPos, moveAlpha);
          transformMoved = true;
        } else if (prevPosDist > 0) {
          entry.group.position.copy(tempTargetPos);
          transformMoved = true;
        }

        if (prevScaleDiff > 1e-4) {
          const nextScale = entry.group.scale.x + (targetScale - entry.group.scale.x) * moveAlpha;
          entry.group.scale.setScalar(nextScale);
          transformMoved = true;
        } else if (prevScaleDiff > 0) {
          entry.group.scale.setScalar(targetScale);
          transformMoved = true;
        }

        if (isHero) {
          const diff = targetRotY - entry.group.rotation.y;
          if (Math.abs(diff) > 1e-4) {
            entry.group.rotation.y += diff * rotAlpha;
            transformMoved = true;
          } else {
            if (entry.group.rotation.y !== targetRotY) transformMoved = true;
            entry.group.rotation.y = targetRotY;
          }
        } else {
          // Shortest-path angular unwind (e.g. spinning 720 deg unwinds 0 deg cleanly!)
          const shortestDelta =
            THREE.MathUtils.euclideanModulo(targetRotY - entry.group.rotation.y + Math.PI, TWO_PI) -
            Math.PI;
          if (Math.abs(shortestDelta) > 1e-4) {
            entry.group.rotation.y += shortestDelta * rotAlpha;
            transformMoved = true;
          } else {
            if (entry.group.rotation.y !== targetRotY) transformMoved = true;
            entry.group.rotation.y = targetRotY;
          }
        }
      }

      // Companion horizontal battery (parented to main battery) slides back behind upright battery in Battery Center Stage
      if (activeGeneration === '2.0' && !morphEffect.isActive) {
        const hideCompanion = snapshot.isCenterStage && snapshot.activeId === 'battery';
        const previousSlide = batterySlide;
        batterySlide = THREE.MathUtils.clamp(batterySlide + (hideCompanion ? 1 : -1) * dt / 0.65, 0, 1);
        models.setBatterySlide(batterySlide);
        if (previousSlide !== batterySlide) transformMoved = true;
      } else {
        batterySlide = 0;
      }

      // Scooter rig animation: parked lean + side stand down in base state, upright + stand retracted in Center Stage
      const poseMoved = models.updateScooterPose(
        dt,
        snapshot.isCenterStage && snapshot.activeId === 'scooter',
      );

      const morphActive = morphEffect.update(dt, {
        isCenterStage: snapshot.isCenterStage,
        activeId: snapshot.activeId,
      });
      const glitchChanged = postProcessing.setGlitch(morphEffect.glitchStrength);

      const desiredGen1Mix = targetGeneration === '1.0' ? 1 : 0;
      const prevGen1Mix = gen1Mix;
      if (Math.abs(desiredGen1Mix - gen1Mix) > 1e-4) {
        gen1Mix += (desiredGen1Mix - gen1Mix) * (1 - Math.exp(-5.0 * dt));
        if (Math.abs(desiredGen1Mix - gen1Mix) <= 1e-3) gen1Mix = desiredGen1Mix;
      }
      const gen1GradeChanging = Math.abs(gen1Mix - prevGen1Mix) > 1e-5;
      stage.setGen1Backdrop(gen1Mix, gen1Settings);
      lighting.setGen1Lighting(gen1Mix, gen1Settings);
      postProcessing.setGtaoBaseIntensity(
        THREE.MathUtils.lerp(0.72, gen1Settings.gtaoIntensity, gen1Mix),
      );

      // Phone hover triggers digital cyber-blue constructs ONLY after the 2s loader completes
      const isPhoneDigitalMode = snapshot.spotlightId === 'phone' && !snapshot.isCenterStage;
      const digitalMix = digitalConstruct.update(dt, isPhoneDigitalMode);
      tagHolograms.update(dt, digitalMix);

      // Spotlight + dark stage activates on ALL 4 objects (including HAWKEYE) after 2s dwell completes
      const spotEntry = snapshot.spotlightId ? models.entries[snapshot.spotlightId] : null;
      const { spotlightMix, shadowDirty } = lighting.update(
        dt,
        snapshot.spotlightId,
        spotEntry,
        snapshot.isCenterStage,
      );
      const spotlightChanging = Math.abs(spotlightMix - prevSpotlightMix) > 1e-4;
      prevSpotlightMix = spotlightMix;

      if (transformMoved || poseMoved) {
        if (transformMoved) interaction.invalidateRaycast();
        lighting.invalidateShadows();
        if (!snapshot.isCenterStage) {
          stage.markReflectorDirty();
          postProcessing.invalidateGeometry();
          outline.invalidateGeometry();
        } else if (centerStageGtaoTick++ % 3 === 0) {
          postProcessing.invalidateGeometry();
        }
        wasTransformMoving = true;
      } else {
        if (wasTransformMoving) {
          wasTransformMoving = false;
          centerStageGtaoTick = 0;
          postProcessing.invalidateGeometry();
        }
        if (morphActive) {
          if (morphEffect.shadowsJustChanged) {
            lighting.invalidateShadows();
          }
          if (
            !quality.pauseReflectorOnMorph &&
            quality.morphReflectorInterval > 0 &&
            morphEffect.frameCount % quality.morphReflectorInterval === 0
          ) {
            stage.markReflectorDirty();
          }
        }
      }

      stage.update(spotlightMix);
      hoverWallColor.set(stage.backdropSettings.wallColor).lerp(gen1WallColor.set(gen1Settings.wallColor), gen1Mix);
      hoverPlinthColor.set(stage.backdropSettings.plinthColor).lerp(gen1PlinthColor.set(gen1Settings.plinthColor), gen1Mix);
      outline.setBackdropColors(hoverWallColor, hoverPlinthColor);
      outline.setSpotlightMix(spotlightMix);
      models.setProductDimming(snapshot.isCenterStage ? snapshot.activeId : null, spotlightMix);
      models.updateEmissives(spotlightMix, snapshot.spotlightId);

      const isDarkStage = spotlightMix > 0.35;
      if (isDarkStage !== lastIsDarkStage) {
        lastIsDarkStage = isDarkStage;
        vignette.classList.toggle('is-dark', isDarkStage);
        heroHeader.classList.toggle('is-dark-stage', isDarkStage);
      }
      const showInspector = snapshot.isCenterStage || (portrait.matches && interaction.stickySpotlight);
      if (showInspector !== lastShowInspector) {
        lastShowInspector = showInspector;
        centerPrompts.inert = !showInspector;
        centerPrompts.classList.toggle('is-visible', showInspector);
      }
      if (interaction.stickySpotlight !== lastIsPhonePrompt) {
        lastIsPhonePrompt = interaction.stickySpotlight;
        centerPrompts.classList.toggle('is-phone', interaction.stickySpotlight);
      }

      // Subtle spotlight focus dolly + spherical orbital pointer parallax around platform center
      if (spotEntry) {
        desiredFocusRadius = spotEntry.config.focusRadiusDelta ?? 0;
        if (snapshot.isCenterStage) desiredFocusRadius -= responsiveZOffset * 0.43;
        desiredFocusLook.set(...spotEntry.config.lookAtFocusOffset);
      } else {
        desiredFocusRadius = 0;
        desiredFocusLook.set(0, 0, 0);
      }

      const focusAlpha = 1 - Math.exp(-4.2 * dt);
      currentFocusRadius += (desiredFocusRadius - currentFocusRadius) * focusAlpha;
      focusLookOffset.lerp(desiredFocusLook, focusAlpha);
      const focusSettled =
        Math.abs(desiredFocusRadius - currentFocusRadius) <= 1e-4 &&
        focusLookOffset.distanceToSquared(desiredFocusLook) <= 1e-6;
      if (focusSettled) {
        currentFocusRadius = desiredFocusRadius;
        focusLookOffset.copy(desiredFocusLook);
      }

      const px = interaction.parallax.x;
      const py = interaction.parallax.y;
      const { maxAzimuth, maxPolarOffset, minPolar, maxPolar } = STAGE_CONFIG.parallax;

      orbitSpherical.set(
        baseSpherical.radius + responsiveZOffset + currentFocusRadius * spotlightMix,
        THREE.MathUtils.clamp(baseSpherical.phi - py * maxPolarOffset, minPolar, maxPolar),
        baseSpherical.theta + px * maxAzimuth,
      );
      orbitCartesian.setFromSpherical(orbitSpherical);

      currentLookAt.copy(orbitAnchor).addScaledVector(focusLookOffset, spotlightMix);
      camera.position.copy(currentLookAt).add(orbitCartesian);
      camera.lookAt(currentLookAt);
      camera.updateMatrixWorld();
      models.updateHeadlightGlow(
        postProcessing.flare, camera,
        postProcessing.fxSettings.headlightGlow,
        spotlightMix,
        snapshot.spotlightId,
      );

      const particlesActive = studioParticles.update(
        dt,
        spotlightMix,
        spotlightMix > 0.04 ? lighting.getSpotlightCone() : null,
      );

      cursorLoader.update(snapshot);
      tagOverlay.update(camera, snapshot, spotlightMix, digitalMix);

      const needsDraw = forceDraw || transformMoved || poseMoved || shadowDirty || morphActive ||
        glitchChanged || particlesActive || gen1GradeChanging || spotlightMix !== lastDrawnMix ||
        digitalConstruct.frameChanged || digitalMix > 0.05 ||
        outline.opacity !== lastOutlineOpacity || snapshot.outlineId !== lastOutlineId ||
        !lastView.equals(camera.matrixWorld);
      if (needsDraw) {
        scene.updateMatrixWorld();
        postProcessing.render(dt, spotlightMix);
        outline.render(renderer, scene, camera);
        tagHolograms.render(
          renderer,
          { height: Math.max(1, container.clientHeight) },
          tagOverlay.getHologramRects(),
          digitalMix,
        );
        forceDraw = false;
        lastView.copy(camera.matrixWorld);
        lastDrawnMix = spotlightMix;
        lastOutlineOpacity = outline.opacity;
        lastOutlineId = snapshot.outlineId;
      }

      benchmark?.end();
      isSceneBusy =
        benchmark?.running ||
        transformMoved ||
        poseMoved ||
        shadowDirty ||
        morphActive ||
        particlesActive ||
        gen1GradeChanging ||
        spotlightChanging ||
        digitalMix > 0.005 ||
        outline.isAnimating ||
        interaction.isAnimating ||
        !focusSettled;

      if (isSceneBusy) {
        settleFramesLeft = 10;
      } else if (settleFramesLeft > 0) {
        settleFramesLeft -= 1;
      }
    } finally {
      inFrame = false;
    }

    if ((isSceneBusy || settleFramesLeft > 0) && rafId === null && isVisible && isTabVisible && !contextLost) {
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  const onWakeEvent = () => wakeLoop();
  container.addEventListener('pointermove', onWakeEvent, { passive: true, capture: true });
  container.addEventListener('pointerdown', onWakeEvent, { passive: true, capture: true });
  renderer.domElement.addEventListener('pointerleave', onWakeEvent, { passive: true });
  window.addEventListener('pointerup', onWakeEvent, { passive: true });
  window.addEventListener('keydown', onWakeEvent, { passive: true });
  promptExitBtn.addEventListener('click', onWakeEvent);
  confirmCancelBtn.addEventListener('click', onWakeEvent);
  confirmGoBtn.addEventListener('click', onWakeEvent);

  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      isVisible = entries[0]?.isIntersecting ?? true;
      if (isVisible) wakeLoop();
      else stopLoop();
    },
    { threshold: 0.02 },
  );
  intersectionObserver.observe(container);

  const onVisibilityChange = () => {
    isTabVisible = document.visibilityState !== 'hidden';
    if (isTabVisible) wakeLoop();
    else stopLoop();
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  const onContextLost = (evt) => {
    evt.preventDefault();
    contextLost = true;
    stopLoop();
  };
  const onContextRestored = () => {
    contextLost = false;
    lighting.invalidateShadows();
    postProcessing.invalidateGeometry();
    outline.invalidateGeometry();
    stage.markReflectorDirty();
    wakeLoop();
  };
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

  wakeLoop();
  requestAnimationFrame(() => loadingOverlay.classList.add('is-hidden'));

  // Start 1.0 background asset prefetch & time-sliced shader warm-up right after first paint
  const prefetchTimer = setTimeout(() => {
    preloadV1Assets().catch(() => {});
  }, 50);

  return {
    destroy() {
      isDestroyed = true;
      benchmark?.dispose();
      clearTimeout(prefetchTimer);
      stopLoop();
      if (toastTimer) clearTimeout(toastTimer);
      container.removeEventListener('pointermove', onWakeEvent, { capture: true });
      container.removeEventListener('pointerdown', onWakeEvent, { capture: true });
      renderer.domElement.removeEventListener('pointerleave', onWakeEvent);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      window.removeEventListener('pointerup', onWakeEvent);
      window.removeEventListener('keydown', onWakeEvent);
      window.removeEventListener('keydown', onDebugKeyDown);
      window.removeEventListener('keydown', onGenKeyDown);
      window.removeEventListener('keydown', onModalKeyDown);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      removeTilt?.();
      interaction.dispose();
      cursorLoader.dispose();
      tagOverlay.dispose();
      debugMenu?.dispose();
      digitalConstruct.dispose();
      tagHolograms.dispose();
      morphEffect.dispose();
      studioParticles.dispose();
      postProcessing.dispose();
      outline.dispose();
      models.dispose();
      stage.dispose();
      lighting.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      vignette.remove();
      heroHeader.remove();
      centerPrompts.remove();
      confirmBackdrop.remove();
      loadingOverlay.remove();
      navToast.remove();
    },
  };
}

const mountEl = document.getElementById('baaz-stage');
if (mountEl) {
  createBaazEcosystemStage(mountEl, { demoMode: true });
}
