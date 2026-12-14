import * as THREE from 'three';

const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;

const CATEGORY_DEFS = [
  { id: 'fx', label: 'FX & Hover' },
  { id: 'scene', label: 'Scene' },
  { id: 'gen2', label: 'Gen 2.0' },
  { id: 'gen1', label: 'Gen 1.0' },
];

const GEN2_TARGET_DEFS = [
  { id: 'scooter', label: 'Scooter 2.0' },
  { id: 'swapStation', label: 'Swap Station 2.0' },
  { id: 'battery', label: 'Battery Upright' },
  { id: 'batteryHoriz', label: 'Battery Horizontal' },
  { id: 'hawkeyeLaptop', label: 'Hawkeye Laptop' },
  { id: 'hawkeyePhone', label: 'Hawkeye Phone' },
];

const GEN1_TARGET_DEFS = [
  { id: 'gen1', label: 'Look & Lighting' },
  { id: 'scooterV1', label: 'Scooter 1.0' },
  { id: 'swapStationV1', label: 'Swap Station 1.0' },
  { id: 'batteryV1_1', label: 'Battery 1.0 (#1)' },
  { id: 'batteryV1_2', label: 'Battery 1.0 (#2)' },
  { id: 'batteryV1_horiz', label: 'Battery 1.0 Horizontal' },
];

const TRANSFORM_SECTIONS = [
  {
    title: 'Position',
    items: [
      { key: 'px', label: 'Pos X', type: 'range', min: -3.5, max: 3.5, step: 0.02 },
      { key: 'py', label: 'Pos Y', type: 'range', min: -0.5, max: 1.5, step: 0.01 },
      { key: 'pz', label: 'Pos Z', type: 'range', min: -3.0, max: 3.0, step: 0.02 },
    ],
  },
  {
    title: 'Rotation',
    items: [
      { key: 'rx', label: 'Rot X', type: 'range', min: -180, max: 180, step: 1, unit: '°' },
      { key: 'ry', label: 'Rot Y', type: 'range', min: -180, max: 180, step: 1, unit: '°' },
      { key: 'rz', label: 'Rot Z', type: 'range', min: -180, max: 180, step: 1, unit: '°' },
    ],
  },
  {
    title: 'Scale',
    items: [{ key: 'sc', label: 'Scale', type: 'range', min: 0.4, max: 1.8, step: 0.01, unit: '×' }],
  },
];

const SCENE_SECTIONS = [
  {
    title: 'Camera',
    items: [
      { key: 'camY', label: 'Height (Y)', type: 'range', min: 0.2, max: 3.2, step: 0.02, group: 'camera' },
      { key: 'camZ', label: 'Distance (Z)', type: 'range', min: 4.5, max: 13.0, step: 0.05, group: 'camera' },
      { key: 'fov', label: 'Field of View', type: 'range', min: 20, max: 55, step: 1, unit: '°', group: 'camera' },
      { key: 'shiftY', label: 'Vertical Shift', type: 'range', min: -0.35, max: 0.2, step: 0.005, group: 'camera' },
    ],
  },
  {
    title: 'Backdrop & Floor',
    items: [
      { key: 'wallZ', label: 'Wall Depth', type: 'range', min: -20.0, max: -3.5, step: 0.1, group: 'backdrop' },
      { key: 'stripeX', label: 'Stripe Offset', type: 'range', min: -12.0, max: 6.0, step: 0.05, group: 'backdrop' },
      { key: 'stripeWidth', label: 'Stripe Width', type: 'range', min: 0.3, max: 4.0, step: 0.05, group: 'backdrop' },
      { key: 'reflectionStrength', label: 'Floor Reflection', type: 'range', min: 0, max: 1, step: 0.01, format: 'percent', group: 'backdrop' },
      { key: 'reflectionSharpness', label: 'Reflection Clarity', type: 'range', min: 0, max: 1, step: 0.01, format: 'percent', group: 'backdrop' },
      { key: 'wallColor', label: 'Wall Color', type: 'color', group: 'backdrop' },
      { key: 'stripeColor', label: 'Stripe Color', type: 'color', group: 'backdrop' },
      { key: 'floorColor', label: 'Floor Color', type: 'color', group: 'backdrop' },
      { key: 'plinthColor', label: 'Plinth Color', type: 'color', group: 'backdrop' },
    ],
  },
];

const FX_SECTIONS = [
  {
    title: 'Hover Highlight',
    hasHoverModeToggle: true,
    items: [
      { key: 'dimOpacity', label: 'Other Opacity', type: 'range', min: 0.1, max: 1.0, step: 0.01, format: 'percent', fadeOnly: true },
      { key: 'outlineColor', label: 'Outline Color', type: 'color', outlineOnly: true },
      { key: 'outlineThickness', label: 'Outline Width', type: 'range', min: 0.5, max: 6.0, step: 0.05, unit: 'px', outlineOnly: true },
      { key: 'outlineOpacity', label: 'Outline Opacity', type: 'range', min: 0.0, max: 1.0, step: 0.02, format: 'percent', outlineOnly: true },
    ],
  },
  {
    title: 'Headlight & Bloom',
    items: [
      { key: 'headlightGlow', label: 'Headlight Glare', type: 'range', min: 0.0, max: 1.5, step: 0.02 },
      { key: 'bloomStrength', label: 'Bloom Strength', type: 'range', min: 0.0, max: 0.6, step: 0.01 },
      { key: 'bloomRadius', label: 'Bloom Radius', type: 'range', min: 0.0, max: 1.2, step: 0.02 },
      { key: 'bloomThreshold', label: 'Bloom Threshold', type: 'range', min: 0.8, max: 4.0, step: 0.05 },
    ],
  },
  {
    title: 'Color Grade & Optics',
    items: [
      { key: 'exposure', label: 'Exposure', type: 'range', min: 0.65, max: 1.45, step: 0.01 },
      { key: 'sceneContrast', label: 'Scene Contrast', type: 'range', min: 0.85, max: 1.4, step: 0.01 },
      { key: 'contrast', label: 'Contrast', type: 'range', min: 0.85, max: 1.35, step: 0.01 },
      { key: 'saturation', label: 'Saturation', type: 'range', min: 0.7, max: 1.4, step: 0.01 },
      { key: 'temperature', label: 'Temperature', type: 'range', min: -0.35, max: 0.35, step: 0.01 },
      { key: 'tint', label: 'Tint', type: 'range', min: -0.25, max: 0.25, step: 0.01 },
      { key: 'shadows', label: 'Shadows', type: 'range', min: -0.15, max: 0.15, step: 0.005 },
      { key: 'highlights', label: 'Highlights', type: 'range', min: -0.15, max: 0.15, step: 0.005 },
      { key: 'vignette', label: 'Vignette', type: 'range', min: 0.0, max: 0.6, step: 0.01 },
      { key: 'diffusion', label: 'Lens Diffusion', type: 'range', min: 0, max: 1, step: 0.01, format: 'percent' },
      { key: 'chromaticAberration', label: 'Chromatic Aberr.', type: 'range', min: 0.0, max: 0.003, step: 0.0001 },
      { key: 'grain', label: 'Film Grain', type: 'range', min: 0.0, max: 0.05, step: 0.002 },
      { key: 'particlesEnabled', label: 'Dust Motes', type: 'checkbox' },
    ],
  },
];

const GEN1_LOOK_SECTIONS = [
  {
    title: 'Gen 1.0 Materials',
    items: [
      { key: 'whiteColor', label: 'White Paint', type: 'color' },
      { key: 'whiteRoughness', label: 'White Rough', type: 'range', min: 0.05, max: 0.6, step: 0.01 },
      { key: 'amberColor', label: 'Amber Orange', type: 'color' },
      { key: 'doorColor', label: 'Door Color', type: 'color' },
      { key: 'doorRoughness', label: 'Door Rough', type: 'range', min: 0.2, max: 0.95, step: 0.01 },
      { key: 'doorBumpScale', label: 'Door Bump', type: 'range', min: 0.0, max: 1.0, step: 0.02 },
      { key: 'batteryColor', label: 'Battery Color', type: 'color' },
      { key: 'batteryRoughness', label: 'Battery Rough', type: 'range', min: 0.15, max: 0.9, step: 0.01 },
      { key: 'peelScale', label: 'Orange Peel', type: 'range', min: 0.0, max: 0.3, step: 0.005 },
    ],
  },
  {
    title: 'Gen 1.0 Studio & Scales',
    items: [
      { key: 'wallColor', label: 'Wall Color', type: 'color' },
      { key: 'floorColor', label: 'Floor Color', type: 'color' },
      { key: 'plinthColor', label: 'Plinth Color', type: 'color' },
      { key: 'envIntensity', label: 'Env Light', type: 'range', min: 0.15, max: 1.0, step: 0.01 },
      { key: 'keyIntensity', label: 'Key Light', type: 'range', min: 1.0, max: 4.5, step: 0.05 },
      { key: 'gtaoIntensity', label: 'GTAO Depth', type: 'range', min: 0.2, max: 1.0, step: 0.02 },
      { key: 'scooterScale', label: 'Scooter Scale', type: 'range', min: 0.6, max: 1.4, step: 0.01, unit: '×' },
      { key: 'swapScale', label: 'Swap Scale', type: 'range', min: 0.6, max: 1.4, step: 0.01, unit: '×' },
      { key: 'batteryScale', label: 'Battery Scale', type: 'range', min: 0.6, max: 1.4, step: 0.01, unit: '×' },
    ],
  },
];

export class DebugMenu {
  constructor(
    rootContainer,
    modelEntries,
    cameraSettings,
    backdropSettings,
    fxSettings,
    outlineSettings,
    profiles,
    initialProfileId,
    callbacks = {},
  ) {
    this.root = rootContainer;
    this.modelEntries = modelEntries;
    this.cameraSettings = cameraSettings;
    this.backdropSettings = backdropSettings;
    this.fxSettings = fxSettings;
    this.outlineSettings = outlineSettings || {
      enabled: true,
      hoverMode: 'opacity',
      dimOpacity: 0.5,
      color: '#ff7f24',
      thickness: 2.35,
      opacity: 1.0,
    };
    this.profiles = profiles || {};
    this.activeProfileId = initialProfileId;
    this.onTransformChange = callbacks.onTransformChange;
    this.onCameraChange = callbacks.onCameraChange;
    this.onBackdropChange = callbacks.onBackdropChange;
    this.onFxChange = callbacks.onFxChange;
    this.onOutlineChange = callbacks.onOutlineChange;
    this.onProfileChange = callbacks.onProfileChange;
    this.onToggleUI = callbacks.onToggleUI;
    this.onToggleTransparentBg = callbacks.onToggleTransparentBg;
    this.onScreenshot = callbacks.onScreenshot;
    this.onToggleParticles = callbacks.onToggleParticles;
    this.gen1Settings = callbacks.gen1Settings || {};
    this.onGen1Change = callbacks.onGen1Change;
    this.onEnsureV1 = callbacks.onEnsureV1;
    this.onV1TransformChange = callbacks.onV1TransformChange;

    this.uiHidden = false;
    this.transparentBg = false;
    this.particlesEnabled = true;

    this.targets = new Map();
    if (modelEntries.scooter) this.targets.set('scooter', { obj: modelEntries.scooter.group, productId: 'scooter' });
    if (modelEntries.swapStation) {
      this.targets.set('swapStation', { obj: modelEntries.swapStation.group, productId: 'swapStation' });
    }
    if (modelEntries.battery) this.targets.set('battery', { obj: modelEntries.battery.group, productId: 'battery' });
    if (modelEntries.batteryHoriz) {
      this.targets.set('batteryHoriz', { obj: modelEntries.batteryHoriz.group, productId: 'batteryHoriz' });
    }
    if (modelEntries.phone?.subParts?.laptop) {
      this.targets.set('hawkeyeLaptop', { obj: modelEntries.phone.subParts.laptop, productId: 'phone' });
    }
    if (modelEntries.phone?.subParts?.phone) {
      this.targets.set('hawkeyePhone', { obj: modelEntries.phone.subParts.phone, productId: 'phone' });
    }

    this.defaults = new Map();
    this.refreshV1Targets();
    this._captureDefaults();
    this.fxDefaults = { ...fxSettings };
    this.outlineDefaults = { ...this.outlineSettings };
    this.gen1Defaults = { ...this.gen1Settings };

    this.activeCategory = 'fx';
    this.activeGen2Target = 'scooter';
    this.activeGen1Target = 'gen1';
    this.isOpen = false;
    this.inputs = {};

    this.container = document.createElement('div');
    this.container.className = 'baaz-debug-root';

    this.toggleBtn = document.createElement('button');
    this.toggleBtn.type = 'button';
    this.toggleBtn.className = 'baaz-debug-toggle';
    this.toggleBtn.textContent = 'DEBUG [D]';

    this.panel = document.createElement('div');
    this.panel.className = 'baaz-debug-panel';
    this.panel.innerHTML = `
      <div class="baaz-debug-header">
        <span class="baaz-debug-title">Stage Inspector</span>
        <div class="baaz-debug-actions">
          <button type="button" class="baaz-debug-btn" data-action="reset">Reset</button>
          <button type="button" class="baaz-debug-btn baaz-debug-btn--accent" data-action="copy">Copy JSON</button>
        </div>
      </div>
      <div class="baaz-debug-tools">
        <button type="button" class="baaz-debug-tool-btn" data-tool="hide-ui">Hide UI</button>
        <button type="button" class="baaz-debug-tool-btn" data-tool="trans-bg">Trans BG</button>
        <button type="button" class="baaz-debug-tool-btn baaz-debug-tool-btn--shot" data-tool="shot">Shot PNG</button>
      </div>
      <div class="baaz-debug-cats">
        ${CATEGORY_DEFS.map(
          (c) => `<button type="button" class="baaz-debug-cat" data-cat="${c.id}">${c.label}</button>`,
        ).join('')}
      </div>
      <div class="baaz-debug-context"></div>
      <div class="baaz-debug-sliders"></div>
    `;

    this.contextBar = this.panel.querySelector('.baaz-debug-context');
    this.slidersContainer = this.panel.querySelector('.baaz-debug-sliders');
    this.hideUiBtn = this.panel.querySelector('[data-tool="hide-ui"]');
    this.transBgBtn = this.panel.querySelector('[data-tool="trans-bg"]');
    this.shotBtn = this.panel.querySelector('[data-tool="shot"]');
    this.outlineToggleBtn = null;

    this.container.appendChild(this.toggleBtn);
    this.container.appendChild(this.panel);
    this.root.appendChild(this.container);

    for (const evtName of ['pointerdown', 'pointermove', 'pointerup', 'click']) {
      this.container.addEventListener(evtName, (evt) => evt.stopPropagation());
    }

    this.toggleBtn.addEventListener('click', () => this.toggle());

    this.hideUiBtn.addEventListener('click', () => {
      this.uiHidden = !this.uiHidden;
      this.hideUiBtn.classList.toggle('is-active', this.uiHidden);
      this.hideUiBtn.textContent = this.uiHidden ? 'Show UI' : 'Hide UI';
      this.onToggleUI?.(this.uiHidden);
    });

    this.transBgBtn.addEventListener('click', () => {
      this.transparentBg = !this.transparentBg;
      this.transBgBtn.classList.toggle('is-active', this.transparentBg);
      this.onToggleTransparentBg?.(this.transparentBg);
    });

    this.shotBtn.addEventListener('click', () => {
      this.onScreenshot?.();
      this.shotBtn.textContent = 'Saved ✓';
      setTimeout(() => {
        this.shotBtn.textContent = 'Shot PNG';
      }, 1200);
    });

    this.panel.querySelectorAll('.baaz-debug-cat').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextCat = btn.dataset.cat;
        if (!nextCat || nextCat === this.activeCategory) return;
        this.activeCategory = nextCat;
        if (nextCat === 'gen1' && this.activeGen1Target !== 'gen1' && !this.targets.has(this.activeGen1Target)) {
          await this._ensureV1TargetLoaded();
        }
        this._rebuildBody();
        this._syncUI();
      });
    });

    this.panel.addEventListener('input', (evt) => {
      const target = evt.target;
      if (!(target instanceof HTMLInputElement)) return;
      this._applyFromUI();
    });

    const resetBtn = this.panel.querySelector('[data-action="reset"]');
    const copyBtn = this.panel.querySelector('[data-action="copy"]');

    resetBtn.addEventListener('click', () => {
      if (this.activeCategory === 'fx') {
        Object.assign(this.fxSettings, this.fxDefaults);
        Object.assign(this.outlineSettings, this.outlineDefaults);
        this.particlesEnabled = true;
        this._syncUI();
        this.onFxChange?.(this.fxSettings);
        this.onOutlineChange?.(this.outlineSettings);
        this.onToggleParticles?.(true);
        return;
      }
      if (this.activeCategory === 'scene') {
        Object.assign(this.cameraSettings, this.cameraDefaults);
        Object.assign(this.backdropSettings, this.backdropDefaults);
        this._syncUI();
        this.onCameraChange?.(this.cameraSettings);
        this.onBackdropChange?.(this.backdropSettings);
        return;
      }
      const targetId = this._getCurrentTargetId();
      if (targetId === 'gen1') {
        Object.assign(this.gen1Settings, this.gen1Defaults);
        this._syncUI();
        this.onGen1Change?.(this.gen1Settings);
        return;
      }
      const def = this.defaults.get(targetId);
      const rec = this.targets.get(targetId);
      if (!def || !rec) return;
      rec.obj.position.copy(def.position);
      rec.obj.rotation.copy(def.rotation);
      rec.obj.scale.setScalar(def.scale);
      this._syncUI();
      if (rec.isV1) {
        this.onV1TransformChange?.(rec.productId);
      } else {
        this.onTransformChange?.(rec.productId);
      }
    });

    copyBtn.addEventListener('click', async () => {
      const payload = {
        profile: this.activeProfileId,
        camera: {
          basePosition: [
            0,
            Number(this.cameraSettings.camY.toFixed(3)),
            Number(this.cameraSettings.camZ.toFixed(3)),
          ],
          fov: Math.round(this.cameraSettings.fov),
          viewShiftYFraction: Number(this.cameraSettings.shiftY.toFixed(3)),
        },
        backdrop: {
          wallZ: Number(this.backdropSettings.wallZ.toFixed(2)),
          stripeX: Number(this.backdropSettings.stripeX.toFixed(2)),
          stripeWidth: Number(this.backdropSettings.stripeWidth.toFixed(2)),
          stripeColor: this.backdropSettings.stripeColor,
          wallColor: this.backdropSettings.wallColor,
          reflectionStrength: this.backdropSettings.reflectionStrength,
          reflectionSharpness: this.backdropSettings.reflectionSharpness,
          floorColor: this.backdropSettings.floorColor,
          plinthColor: this.backdropSettings.plinthColor,
        },
        fx: { ...this.fxSettings },
        gen1: { ...this.gen1Settings },
        outline: { ...this.outlineSettings },
      };
      for (const [id, rec] of this.targets.entries()) {
        const g = rec.obj;
        payload[id] = {
          ...(id === 'batteryHoriz' ? { visible: g.visible } : {}),
          position: [
            Number(g.position.x.toFixed(3)),
            Number(g.position.y.toFixed(3)),
            Number(g.position.z.toFixed(3)),
          ],
          rotationY: Number(g.rotation.y.toFixed(3)),
          rotationDeg: [
            Math.round(g.rotation.x * RAD_TO_DEG),
            Math.round(g.rotation.y * RAD_TO_DEG),
            Math.round(g.rotation.z * RAD_TO_DEG),
          ],
          scale: Number(g.scale.x.toFixed(3)),
        };
      }
      const jsonText = JSON.stringify(payload, null, 2);
      try {
        await navigator.clipboard.writeText(jsonText);
        copyBtn.textContent = 'Copied ✓';
      } catch {
        console.info('Baaz Debug Transforms:\n' + jsonText);
        copyBtn.textContent = 'Logged ✓';
      }
      setTimeout(() => {
        copyBtn.textContent = 'Copy JSON';
      }, 1400);
    });

    this._onKeyDown = (evt) => {
      if (evt.key.toLowerCase() === 'd' && !evt.ctrlKey && !evt.metaKey && !evt.altKey) {
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        this.toggle();
      }
    };
    window.addEventListener('keydown', this._onKeyDown);

    this._rebuildBody();
    this._syncUI();
  }

  _getCurrentTargetId() {
    if (this.activeCategory === 'gen2') return this.activeGen2Target;
    if (this.activeCategory === 'gen1') return this.activeGen1Target;
    return this.activeCategory;
  }

  async _ensureV1TargetLoaded() {
    if (!this.onEnsureV1) return;
    await this.onEnsureV1();
    this.refreshV1Targets();
  }

  refreshV1Targets() {
    const v1Map = [
      ['scooterV1', { obj: this.modelEntries.scooter?.v1Root, productId: 'scooter', isV1: true }],
      ['swapStationV1', { obj: this.modelEntries.swapStation?.v1Root, productId: 'swapStation', isV1: true }],
      ['batteryV1_1', { obj: this.modelEntries.battery?.v1SubParts?.bat1, productId: 'battery', isV1: true }],
      ['batteryV1_2', { obj: this.modelEntries.battery?.v1SubParts?.bat2, productId: 'battery', isV1: true }],
      ['batteryV1_horiz', { obj: this.modelEntries.battery?.v1SubParts?.batHoriz, productId: 'battery', isV1: true }],
    ];
    for (const [id, rec] of v1Map) {
      if (!rec.obj) continue;
      this.targets.set(id, rec);
      if (!this.defaults.has(id)) {
        this.defaults.set(id, {
          position: rec.obj.position.clone(),
          rotation: rec.obj.rotation.clone(),
          scale: rec.obj.scale.x,
        });
      }
    }
  }

  _captureDefaults() {
    for (const [id, rec] of this.targets.entries()) {
      this.defaults.set(id, {
        position: rec.obj.position.clone(),
        rotation: rec.obj.rotation.clone(),
        scale: rec.obj.scale.x,
      });
    }
    this.cameraDefaults = { ...this.cameraSettings };
    this.backdropDefaults = { ...this.backdropSettings };
  }

  _renderContextBar() {
    this.contextBar.innerHTML = '';

    if (this.activeCategory === 'scene') {
      const wrap = document.createElement('div');
      wrap.className = 'baaz-debug-profiles';
      const lbl = document.createElement('span');
      lbl.className = 'baaz-debug-profile-lbl';
      lbl.textContent = 'Layout';
      wrap.appendChild(lbl);

      for (const prof of Object.values(this.profiles)) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'baaz-debug-profile-btn';
        btn.dataset.profile = prof.id;
        btn.textContent = prof.label;
        btn.addEventListener('click', () => {
          if (prof.id === this.activeProfileId) return;
          this.activeProfileId = prof.id;
          this.onProfileChange?.(prof.id);
          this._captureDefaults();
          this._syncUI();
        });
        wrap.appendChild(btn);
      }
      this.contextBar.appendChild(wrap);
      return;
    }

    if (this.activeCategory === 'gen2' || this.activeCategory === 'gen1') {
      const row = document.createElement('div');
      row.className = 'baaz-debug-select-row';
      const lbl = document.createElement('span');
      lbl.className = 'baaz-debug-profile-lbl';
      lbl.textContent = 'Target';

      const select = document.createElement('select');
      select.className = 'baaz-debug-select';
      const defs = this.activeCategory === 'gen2' ? GEN2_TARGET_DEFS : GEN1_TARGET_DEFS;
      const currentVal = this._getCurrentTargetId();
      for (const d of defs) {
        const opt = document.createElement('option');
        opt.value = d.id;
        opt.textContent = d.label;
        opt.selected = d.id === currentVal;
        select.appendChild(opt);
      }

      select.addEventListener('change', async () => {
        if (this.activeCategory === 'gen2') {
          this.activeGen2Target = select.value;
        } else {
          this.activeGen1Target = select.value;
          if (select.value !== 'gen1' && !this.targets.has(select.value)) {
            await this._ensureV1TargetLoaded();
          }
        }
        this._rebuildBody();
        this._syncUI();
      });

      row.appendChild(lbl);
      row.appendChild(select);
      this.contextBar.appendChild(row);
    }
  }

  _rebuildBody() {
    this._renderContextBar();
    this.slidersContainer.innerHTML = '';
    this.inputs = {};
    this.outlineToggleBtn = null;

    let sections;
    if (this.activeCategory === 'fx') {
      sections = FX_SECTIONS;
    } else if (this.activeCategory === 'scene') {
      sections = SCENE_SECTIONS;
    } else if (this.activeCategory === 'gen1' && this.activeGen1Target === 'gen1') {
      sections = GEN1_LOOK_SECTIONS;
    } else {
      sections = TRANSFORM_SECTIONS;
    }

    for (const sec of sections) {
      const secEl = document.createElement('div');
      secEl.className = 'baaz-debug-section';

      const titleEl = document.createElement('div');
      titleEl.className = 'baaz-debug-section-title';
      titleEl.textContent = sec.title;
      secEl.appendChild(titleEl);

      if (sec.hasHoverModeToggle) {
        const modeRow = document.createElement('div');
        modeRow.className = 'baaz-debug-mode-row';
        const modeLbl = document.createElement('span');
        modeLbl.className = 'baaz-debug-label';
        modeLbl.textContent = 'Hover Style';
        const modeBtn = document.createElement('button');
        modeBtn.type = 'button';
        modeBtn.className = 'baaz-debug-mode-btn';
        modeBtn.dataset.tool = 'outline';
        modeBtn.addEventListener('click', () => {
          this.outlineSettings.enabled = true;
          this.outlineSettings.hoverMode =
            this.outlineSettings.hoverMode === 'opacity' ? 'outline' : 'opacity';
          this._syncHoverToggleBtn();
          this._syncMutedHoverRows();
          this.onOutlineChange?.(this.outlineSettings);
        });
        modeRow.appendChild(modeLbl);
        modeRow.appendChild(modeBtn);
        secEl.appendChild(modeRow);
        this.outlineToggleBtn = modeBtn;
      }

      for (const def of sec.items) {
        const row = document.createElement('label');
        row.className = 'baaz-debug-row';
        if (def.outlineOnly) row.dataset.outlineOnly = '1';
        if (def.fadeOnly) row.dataset.fadeOnly = '1';

        if (def.type === 'color') {
          row.innerHTML = `
            <span class="baaz-debug-label">${def.label}</span>
            <input type="color" class="baaz-debug-color" data-key="${def.key}" />
            <span class="baaz-debug-val" data-val="${def.key}">#FF6300</span>
          `;
        } else if (def.type === 'checkbox') {
          row.innerHTML = `
            <span class="baaz-debug-label">${def.label}</span>
            <input type="checkbox" class="baaz-debug-checkbox" data-key="${def.key}" />
            <span class="baaz-debug-val" data-val="${def.key}">On</span>
          `;
        } else {
          row.innerHTML = `
            <span class="baaz-debug-label">${def.label}</span>
            <input
              type="range"
              class="baaz-debug-range"
              data-key="${def.key}"
              min="${def.min}"
              max="${def.max}"
              step="${def.step}"
            />
            <span class="baaz-debug-val" data-val="${def.key}">0</span>
          `;
        }
        secEl.appendChild(row);
        this.inputs[def.key] = {
          input: row.querySelector('input'),
          valEl: row.querySelector('[data-val]'),
          rowEl: row,
          type: def.type,
          unit: def.unit || '',
          format: def.format || '',
          step: def.step || 0.01,
        };
      }

      this.slidersContainer.appendChild(secEl);
    }
  }

  toggle(force) {
    this.isOpen = typeof force === 'boolean' ? force : !this.isOpen;
    this.panel.classList.toggle('is-open', this.isOpen);
    this.toggleBtn.classList.toggle('is-active', this.isOpen);
  }

  _syncHoverToggleBtn() {
    if (!this.outlineToggleBtn) return;
    const isFade = (this.outlineSettings.hoverMode || 'opacity') === 'opacity';
    this.outlineToggleBtn.classList.toggle('is-active', isFade);
    this.outlineToggleBtn.textContent = isFade ? 'Fade Others' : 'Outline';
  }

  _syncMutedHoverRows() {
    const isFade = (this.outlineSettings.hoverMode || 'opacity') === 'opacity';
    this.slidersContainer.querySelectorAll('[data-outline-only]').forEach((el) => {
      el.classList.toggle('is-muted', isFade);
    });
    this.slidersContainer.querySelectorAll('[data-fade-only]').forEach((el) => {
      el.classList.toggle('is-muted', !isFade);
    });
  }

  _syncUI() {
    this.panel.querySelectorAll('.baaz-debug-cat').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.cat === this.activeCategory);
    });
    this.panel.querySelectorAll('.baaz-debug-profile-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.profile === this.activeProfileId);
    });
    this._syncHoverToggleBtn();
    this._syncMutedHoverRows();

    let values;
    if (this.activeCategory === 'fx') {
      values = {
        ...this.fxSettings,
        dimOpacity: this.outlineSettings.dimOpacity ?? 0.5,
        outlineColor: this.outlineSettings.color,
        outlineThickness: this.outlineSettings.thickness,
        outlineOpacity: this.outlineSettings.opacity,
        particlesEnabled: this.particlesEnabled,
      };
    } else if (this.activeCategory === 'scene') {
      values = { ...this.cameraSettings, ...this.backdropSettings };
    } else if (this.activeCategory === 'gen1' && this.activeGen1Target === 'gen1') {
      values = { ...this.gen1Settings };
    } else {
      const rec = this.targets.get(this._getCurrentTargetId());
      if (!rec) return;
      const g = rec.obj;
      values = {
        px: g.position.x,
        py: g.position.y,
        pz: g.position.z,
        rx: THREE.MathUtils.euclideanModulo(g.rotation.x * RAD_TO_DEG + 180, 360) - 180,
        ry: THREE.MathUtils.euclideanModulo(g.rotation.y * RAD_TO_DEG + 180, 360) - 180,
        rz: THREE.MathUtils.euclideanModulo(g.rotation.z * RAD_TO_DEG + 180, 360) - 180,
        sc: g.scale.x,
      };
    }

    for (const [key, val] of Object.entries(values)) {
      const field = this.inputs[key];
      if (!field) continue;
      if (field.type === 'checkbox') {
        field.input.checked = Boolean(val);
        field.valEl.textContent = val ? 'On' : 'Off';
      } else if (field.type === 'color') {
        field.input.value = String(val);
        field.valEl.textContent = String(val).toUpperCase();
      } else if (field.format === 'percent') {
        field.input.value = String(val);
        field.valEl.textContent = `${Math.round(val * 100)}%`;
      } else {
        field.input.value = String(val);
        const formatted =
          field.step >= 1
            ? Math.round(val)
            : field.step < 0.001
              ? val.toFixed(4)
              : field.step <= 0.005
                ? val.toFixed(3)
                : val.toFixed(2);
        field.valEl.textContent = `${formatted}${field.unit}`;
      }
    }
  }

  _applyFromUI() {
    const getNum = (k) => parseFloat(this.inputs[k].input.value);
    const getStr = (k) => String(this.inputs[k].input.value);

    if (this.activeCategory === 'scene') {
      this.cameraSettings.camY = getNum('camY');
      this.cameraSettings.camZ = getNum('camZ');
      this.cameraSettings.fov = getNum('fov');
      this.cameraSettings.shiftY = getNum('shiftY');
      this.backdropSettings.wallZ = getNum('wallZ');
      this.backdropSettings.stripeX = getNum('stripeX');
      this.backdropSettings.stripeWidth = getNum('stripeWidth');
      this.backdropSettings.stripeColor = getStr('stripeColor');
      this.backdropSettings.wallColor = getStr('wallColor');
      this.backdropSettings.reflectionStrength = getNum('reflectionStrength');
      this.backdropSettings.reflectionSharpness = getNum('reflectionSharpness');
      this.backdropSettings.floorColor = getStr('floorColor');
      this.backdropSettings.plinthColor = getStr('plinthColor');
      this._syncUI();
      this.onCameraChange?.(this.cameraSettings);
      this.onBackdropChange?.(this.backdropSettings);
      return;
    }

    if (this.activeCategory === 'gen1' && this.activeGen1Target === 'gen1') {
      for (const sec of GEN1_LOOK_SECTIONS) {
        for (const def of sec.items) {
          this.gen1Settings[def.key] = def.type === 'color' ? getStr(def.key) : getNum(def.key);
        }
      }
      this._syncUI();
      this.onGen1Change?.(this.gen1Settings);
      return;
    }

    if (this.activeCategory === 'fx') {
      this.outlineSettings.dimOpacity = getNum('dimOpacity');
      this.outlineSettings.color = getStr('outlineColor');
      this.outlineSettings.thickness = getNum('outlineThickness');
      this.outlineSettings.opacity = getNum('outlineOpacity');
      const nextParticles = Boolean(this.inputs.particlesEnabled?.input.checked);
      const particlesChanged = nextParticles !== this.particlesEnabled;
      this.particlesEnabled = nextParticles;
      for (const sec of FX_SECTIONS) {
        for (const def of sec.items) {
          if (def.key === 'dimOpacity' || def.key.startsWith('outline') || def.type === 'checkbox') continue;
          this.fxSettings[def.key] = getNum(def.key);
        }
      }
      this._syncUI();
      this.onFxChange?.(this.fxSettings);
      this.onOutlineChange?.(this.outlineSettings);
      if (particlesChanged) {
        this.onToggleParticles?.(this.particlesEnabled);
      }
      return;
    }

    const rec = this.targets.get(this._getCurrentTargetId());
    if (!rec) return;

    rec.obj.position.set(getNum('px'), getNum('py'), getNum('pz'));
    rec.obj.rotation.set(getNum('rx') * DEG_TO_RAD, getNum('ry') * DEG_TO_RAD, getNum('rz') * DEG_TO_RAD);
    rec.obj.scale.setScalar(getNum('sc'));
    this._syncUI();
    if (rec.isV1) {
      this.onV1TransformChange?.(rec.productId);
    } else {
      this.onTransformChange?.(rec.productId);
    }
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    this.container.remove();
  }
}
