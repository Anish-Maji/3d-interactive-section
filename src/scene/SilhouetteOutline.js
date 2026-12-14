import * as THREE from 'three';

export class SilhouetteOutline {
  constructor(width = 1, height = 1, dpr = 1, outlineDirs = 16) {
    const dirs = Math.max(8, Math.min(24, Math.round(outlineDirs)));
    const angleStep = ((Math.PI * 2) / dirs).toFixed(10);
    const maskScale = Math.min(dpr, 1.0);
    this.maskRT = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(width * maskScale)),
      Math.max(1, Math.floor(height * maskScale)),
      {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        // The quad samples only red. Every selected surface writes the same mask value.
        format: THREE.RedFormat,
        depthBuffer: true,
        stencilBuffer: false,
      },
    );

    this.maskMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
    });

    this.dimMaskMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      depthTest: true,
      depthWrite: true,
    });

    this.occluderMaskMaterial = new THREE.MeshBasicMaterial({
      color: 0x000000,
      side: THREE.DoubleSide,
      depthTest: true,
      depthWrite: true,
    });

    this.quadScene = new THREE.Scene();
    this.quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.quadMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tMask: { value: this.maskRT.texture },
        uTexelSize: { value: new THREE.Vector2(1 / Math.max(1, width), 1 / Math.max(1, height)) },
        uColor: { value: new THREE.Color(0xff7f24) },
        uOpacity: { value: 0.0 },
        uThickness: { value: 2.35 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tMask;
        uniform vec2 uTexelSize;
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform float uThickness;
        varying vec2 vUv;

        void main() {
          if (uOpacity <= 0.001) discard;

          float center = texture2D(tMask, vUv).r;
          if (center > 0.85) discard;

          float innerMax = 0.0;
          float outerMax = 0.0;

          // Radial contour sampling across 2 concentric rings for smooth anti-aliased silhouettes
          const int DIRS = ${dirs};
          for (int i = 0; i < DIRS; i++) {
            float angle = float(i) * ${angleStep};
            vec2 dir = vec2(cos(angle), sin(angle));
            float s1 = texture2D(tMask, vUv + dir * uTexelSize * uThickness).r;
            float s2 = texture2D(tMask, vUv + dir * uTexelSize * (uThickness * 1.75)).r;
            innerMax = max(innerMax, s1);
            outerMax = max(outerMax, s2);
          }

          float edge = clamp(innerMax - center, 0.0, 1.0);
          float halo = clamp(outerMax - max(center, innerMax), 0.0, 1.0) * 0.28;
          float alpha = clamp(edge * 0.96 + halo, 0.0, 1.0) * uOpacity;

          if (alpha <= 0.004) discard;
          gl_FragColor = vec4(uColor, alpha);
          #include <colorspace_fragment>
        }
      `,
    });

    const quadGeo = new THREE.PlaneGeometry(2, 2);
    this.quadMesh = new THREE.Mesh(quadGeo, this.quadMaterial);
    this.quadMesh.frustumCulled = false;
    this.quadScene.add(this.quadMesh);

    this.fadeQuadScene = new THREE.Scene();
    this.fadeQuadMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tMask: { value: this.maskRT.texture },
        uFadeAlpha: { value: 0.0 },
        uWallColor: { value: new THREE.Color('#d5dbe4') },
        uPlinthColor: { value: new THREE.Color('#eceff4') },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tMask;
        uniform float uFadeAlpha;
        uniform vec3 uWallColor;
        uniform vec3 uPlinthColor;
        varying vec2 vUv;

        void main() {
          if (uFadeAlpha <= 0.002) discard;
          float mask = texture2D(tMask, vUv).r;
          if (mask <= 0.004) discard;
          vec3 bg = mix(uPlinthColor, uWallColor, smoothstep(0.22, 0.68, vUv.y));
          gl_FragColor = vec4(bg, mask * uFadeAlpha);
          #include <colorspace_fragment>
        }
      `,
    });
    this.fadeQuadMesh = new THREE.Mesh(quadGeo.clone(), this.fadeQuadMaterial);
    this.fadeQuadMesh.frustumCulled = false;
    this.fadeQuadScene.add(this.fadeQuadMesh);

    this.selectedGroups = [];
    this.otherGroups = [];
    this.opacity = 0;
    this.targetOpacity = 0;
    this._spotlightMix = 0;
    this._viewportWidth = Math.max(1, width);
    this._viewportHeight = Math.max(1, height);
    this._localBoxes = new WeakMap();
    this._corner = new THREE.Vector3();
    this._prevScissor = new THREE.Vector4();
    this._prevClearColor = new THREE.Color();
    this._maskDirty = true;
    this._lastView = new THREE.Matrix4();
    this._lastProjection = new THREE.Matrix4();
    this.settings = {
      enabled: true,
      hoverMode: 'opacity',
      dimOpacity: 0.50,
      color: '#ff7f24',
      thickness: 2.35,
      opacity: 1.0,
    };
  }

  get isAnimating() {
    const desired = this.settings.enabled ? this.targetOpacity : 0.0;
    return Math.abs(this.opacity - desired) > 0.002;
  }

  applySettings() {
    this.quadMaterial.uniforms.uColor.value.set(this.settings.color);
    this.quadMaterial.uniforms.uThickness.value = this.settings.thickness;
    const spotSuppress = 1.0 - Math.min(1.0, this._spotlightMix * 2.5);
    this.fadeQuadMaterial.uniforms.uFadeAlpha.value =
      (1.0 - this.settings.dimOpacity) * this.opacity * spotSuppress;
    this._maskDirty = true;
  }

  setBackdropColors(wallColor, plinthColor) {
    if (wallColor) this.fadeQuadMaterial.uniforms.uWallColor.value.copy(wallColor);
    if (plinthColor) this.fadeQuadMaterial.uniforms.uPlinthColor.value.copy(plinthColor);
  }

  setSpotlightMix(mix) {
    this._spotlightMix = mix;
  }

  _clearLayerAssignments() {
    for (const prev of this.selectedGroups) {
      prev.traverse((obj) => {
        if (obj.isMesh && !obj.userData?.isHitProxy && !obj.userData?.isDigitalOverlay) {
          obj.layers.disable(1);
        }
      });
    }
    for (const prev of this.otherGroups) {
      prev.traverse((obj) => {
        if (obj.isMesh && !obj.userData?.isHitProxy && !obj.userData?.isDigitalOverlay) {
          obj.layers.disable(4);
        }
      });
    }
    this.selectedGroups = [];
    this.otherGroups = [];
  }

  clearImmediate() {
    this._clearLayerAssignments();
    this.opacity = 0;
    this.targetOpacity = 0;
    this.quadMaterial.uniforms.uOpacity.value = 0;
    this.fadeQuadMaterial.uniforms.uFadeAlpha.value = 0;
    this._maskDirty = true;
  }

  setSelectedObject(groupOrGroups, otherGroupOrGroups = []) {
    const nextGroups = Array.isArray(groupOrGroups)
      ? groupOrGroups.filter(Boolean)
      : groupOrGroups
        ? [groupOrGroups]
        : [];
    const nextOthers = Array.isArray(otherGroupOrGroups)
      ? otherGroupOrGroups.filter(Boolean)
      : otherGroupOrGroups
        ? [otherGroupOrGroups]
        : [];

    // When cursor exits hover, keep current layers & mask cached so opacity fades out smoothly
    if (nextGroups.length === 0) {
      this.targetOpacity = 0.0;
      return;
    }

    const sameSelected =
      nextGroups.length === this.selectedGroups.length &&
      nextGroups.every((g, i) => g === this.selectedGroups[i]);
    const sameOthers =
      nextOthers.length === this.otherGroups.length &&
      nextOthers.every((g, i) => g === this.otherGroups[i]);
    if (sameSelected && sameOthers) {
      this.targetOpacity = 1.0;
      return;
    }
    this._maskDirty = true;

    if (!sameSelected) {
      for (const prev of this.selectedGroups) {
        prev.traverse((obj) => {
          if (obj.isMesh && !obj.userData?.isHitProxy && !obj.userData?.isDigitalOverlay) {
            obj.layers.disable(1);
          }
        });
      }
      this.selectedGroups = nextGroups;
      for (const g of this.selectedGroups) {
        g.traverse((obj) => {
          if (obj.isMesh && !obj.userData?.isHitProxy && !obj.userData?.isDigitalOverlay) {
            obj.layers.enable(1);
          }
        });
      }
    }

    if (!sameOthers) {
      for (const prev of this.otherGroups) {
        prev.traverse((obj) => {
          if (obj.isMesh && !obj.userData?.isHitProxy && !obj.userData?.isDigitalOverlay) {
            obj.layers.disable(4);
          }
        });
      }
      this.otherGroups = nextOthers;
      for (const g of this.otherGroups) {
        g.traverse((obj) => {
          if (obj.isMesh && !obj.userData?.isHitProxy && !obj.userData?.isDigitalOverlay) {
            obj.layers.enable(4);
          }
        });
      }
    }
    this.targetOpacity = 1.0;
  }

  refreshSelection() {
    for (const g of this.selectedGroups) {
      g.traverse((obj) => {
        if (obj.isMesh && !obj.userData?.isHitProxy && !obj.userData?.isDigitalOverlay) {
          obj.layers.enable(1);
        }
      });
    }
    for (const g of this.otherGroups) {
      g.traverse((obj) => {
        if (obj.isMesh && !obj.userData?.isHitProxy && !obj.userData?.isDigitalOverlay) {
          obj.layers.enable(4);
        }
      });
    }
    this._maskDirty = true;
  }

  update(dt) {
    const desired = this.settings.enabled ? this.targetOpacity : 0.0;
    const speed = desired > this.opacity ? 11.0 : 8.5;
    this.opacity += (desired - this.opacity) * (1 - Math.exp(-speed * dt));
    if (Math.abs(this.opacity - desired) < 0.002) {
      this.opacity = desired;
      if (desired === 0 && this.selectedGroups.length > 0) {
        this._clearLayerAssignments();
      }
    }
    this.quadMaterial.uniforms.uOpacity.value = this.opacity * this.settings.opacity;
    const spotSuppress = 1.0 - Math.min(1.0, this._spotlightMix * 2.5);
    this.fadeQuadMaterial.uniforms.uFadeAlpha.value =
      (1.0 - this.settings.dimOpacity) * this.opacity * spotSuppress;
  }

  resize(width, height, dpr) {
    this._maskDirty = true;
    this._viewportWidth = Math.max(1, width);
    this._viewportHeight = Math.max(1, height);
    const maskScale = Math.min(dpr, 1.0);
    const w = Math.max(1, Math.floor(width * maskScale));
    const h = Math.max(1, Math.floor(height * maskScale));
    this.maskRT.setSize(w, h);
    // Keep outline thickness consistent in CSS pixels regardless of DPR
    this.quadMaterial.uniforms.uTexelSize.value.set(1 / Math.max(1, width), 1 / Math.max(1, height));
  }

  _getLocalBox(group) {
    let box = this._localBoxes.get(group);
    if (box) return box;

    const size = group.userData?.size;
    if (size) {
      // Fast O(1) bounds from loadModels' precomputed size (padded slightly for lean/rig motion)
      const hx = size.x * 0.55 + 0.12;
      const hz = size.z * 0.55 + 0.12;
      box = new THREE.Box3(
        new THREE.Vector3(-hx, -0.05, -hz),
        new THREE.Vector3(hx, size.y + 0.12, hz),
      );
    } else {
      box = new THREE.Box3().setFromObject(group).expandByScalar(0.1);
    }
    this._localBoxes.set(group, box);
    return box;
  }

  _computeScreenScissor(camera) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let hasBox = false;

    for (const g of this.selectedGroups) {
      const box = this._getLocalBox(g);
      if (box.isEmpty()) continue;
      hasBox = true;
      const { min, max } = box;
      const mw = g.matrixWorld;
      for (let ix = 0; ix < 2; ix++) {
        const x = ix === 0 ? min.x : max.x;
        for (let iy = 0; iy < 2; iy++) {
          const y = iy === 0 ? min.y : max.y;
          for (let iz = 0; iz < 2; iz++) {
            const z = iz === 0 ? min.z : max.z;
            this._corner.set(x, y, z).applyMatrix4(mw).project(camera);
            if (this._corner.z > 1 || this._corner.z < -1) return null;
            if (this._corner.x < minX) minX = this._corner.x;
            if (this._corner.x > maxX) maxX = this._corner.x;
            if (this._corner.y < minY) minY = this._corner.y;
            if (this._corner.y > maxY) maxY = this._corner.y;
          }
        }
      }
    }
    if (!hasBox) return null;

    const w = this._viewportWidth;
    const h = this._viewportHeight;
    const pad = Math.ceil(this.settings.thickness * 2.5 + 8);
    const sx = Math.max(0, Math.floor((minX * 0.5 + 0.5) * w) - pad);
    const sy = Math.max(0, Math.floor((minY * 0.5 + 0.5) * h) - pad);
    const ex = Math.min(w, Math.ceil((maxX * 0.5 + 0.5) * w) + pad);
    const ey = Math.min(h, Math.ceil((maxY * 0.5 + 0.5) * h) + pad);
    return { x: sx, y: sy, w: ex - sx, h: ey - sy };
  }

  invalidateGeometry() { this._maskDirty = true; }

  render(renderer, scene, camera) {
    if (this.selectedGroups.length === 0 || this.opacity <= 0.002) return;

    const isOpacityMode = this.settings.hoverMode === 'opacity';
    if (isOpacityMode) {
      if (this.otherGroups.length === 0 || this.fadeQuadMaterial.uniforms.uFadeAlpha.value <= 0.002) return;
    }

    const scissor = isOpacityMode ? null : this._computeScreenScissor(camera);
    if (!isOpacityMode && scissor && (scissor.w <= 0 || scissor.h <= 0)) return;

    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevBg = scene.background;
    const prevOverride = scene.overrideMaterial;
    const prevClearColor = renderer.getClearColor(this._prevClearColor);
    const prevClearAlpha = renderer.getClearAlpha();

    const needsMask = this._maskDirty || !this._lastView.equals(camera.matrixWorld) ||
      !this._lastProjection.equals(camera.projectionMatrix);
    if (needsMask) {
      const previousLayers = camera.layers.mask;
      scene.background = null;
      renderer.setRenderTarget(this.maskRT);
      renderer.autoClear = false;
      renderer.setClearColor(0x000000, 0);

      if (isOpacityMode) {
        renderer.clear(true, true, false);
        camera.layers.set(4);
        scene.overrideMaterial = this.dimMaskMaterial;
        renderer.render(scene, camera);
        camera.layers.set(1);
        scene.overrideMaterial = this.occluderMaskMaterial;
        renderer.render(scene, camera);
      } else {
        renderer.clear(true, false, false);
        camera.layers.set(1);
        scene.overrideMaterial = this.maskMaterial;
        renderer.render(scene, camera);
      }

      camera.layers.mask = previousLayers;
      scene.background = prevBg;
      scene.overrideMaterial = prevOverride;
      renderer.setClearColor(prevClearColor, prevClearAlpha);
      this._lastView.copy(camera.matrixWorld);
      this._lastProjection.copy(camera.projectionMatrix);
      this._maskDirty = false;
    }

    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = false;
    if (isOpacityMode) {
      renderer.render(this.fadeQuadScene, this.quadCamera);
    } else if (scissor) {
      const prevScissorTest = renderer.getScissorTest();
      renderer.getScissor(this._prevScissor);
      renderer.setScissorTest(true);
      renderer.setScissor(scissor.x, scissor.y, scissor.w, scissor.h);
      renderer.render(this.quadScene, this.quadCamera);
      renderer.setScissor(this._prevScissor);
      renderer.setScissorTest(prevScissorTest);
    } else {
      renderer.render(this.quadScene, this.quadCamera);
    }
    renderer.autoClear = prevAutoClear;
  }

  dispose() {
    this.maskRT.dispose();
    this.maskMaterial.dispose();
    this.dimMaskMaterial.dispose();
    this.occluderMaskMaterial.dispose();
    this.quadMaterial.dispose();
    this.quadMesh.geometry.dispose();
    this.fadeQuadMaterial.dispose();
    this.fadeQuadMesh.geometry.dispose();
  }
}
