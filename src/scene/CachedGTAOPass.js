import { Matrix4, ShaderMaterial, NoBlending } from 'three';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

// AO depends on geometry and camera, not lighting or the animated digital shader.
// Keep the r175 GTAO/denoise implementation and reuse its result until invalidated.
export class CachedGTAOPass extends GTAOPass {
  constructor(scene, camera, width, height, { cameraEpsilon = 0, cameraRefreshMs = 0 } = {}) {
    super(scene, camera, width, height);
    this.cameraEpsilon = cameraEpsilon;
    this.cameraRefreshMs = cameraRefreshMs;
    this.output = GTAOPass.OUTPUT.Off;
    this.dirty = true;
    this._lastCameraBakeAt = -Infinity;
    this._prevSeenView = new Matrix4();
    this._prevSeenProjection = new Matrix4();
    this._hasSeenCamera = false;
    this.lastView = new Matrix4();
    this.lastProjection = new Matrix4();
    this.compositeMaterial = new ShaderMaterial({
      depthTest: false, depthWrite: false, blending: NoBlending,
      uniforms: { tDiffuse: { value: null }, tAO: { value: this.pdRenderTarget.texture }, intensity: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tDiffuse;
        uniform sampler2D tAO;
        uniform float intensity;
        void main() {
          vec4 color = texture2D(tDiffuse, vUv);
          vec4 ao = texture2D(tAO, vUv);
          gl_FragColor = vec4(color.rgb * mix(vec3(1.), ao.rgb, intensity), color.a);
        }
      `,
    });
    this.compositeQuad = new FullScreenQuad(this.compositeMaterial);
  }

  invalidate() { this.dirty = true; }

  _matricesClose(a, b, eps) {
    if (eps <= 0) return a.equals(b);
    const ae = a.elements;
    const be = b.elements;
    for (let i = 0; i < 16; i++) {
      if (Math.abs(ae[i] - be[i]) > eps) return false;
    }
    return true;
  }

  setSize(width, height) {
    super.setSize(width, height);
    this.invalidate();
  }

  _overrideVisibility() {
    // Only these currently visible objects need restoring. Hidden subtrees can
    // be skipped entirely while collecting the normal/depth pass exclusions.
    this.scene.traverseVisible(object => {
      if (object.isPoints || object.isLine || object.isSprite || object.isReflector ||
          object.userData.excludeFromAO || object.userData.isDigitalOverlay) {
        this._visibilityCache.set(object, true);
        object.visible = false;
      }
    });
  }

  _restoreVisibility() {
    for (const object of this._visibilityCache.keys()) object.visible = true;
    this._visibilityCache.clear();
  }

  render(renderer, writeBuffer, readBuffer) {
    const cameraChangedFromBaked =
      !this._matricesClose(this.lastView, this.camera.matrixWorld, this.cameraEpsilon) ||
      !this._matricesClose(this.lastProjection, this.camera.projectionMatrix, this.cameraEpsilon);
    const now = this.cameraRefreshMs > 0 ? performance.now() : 0;

    let shouldBake = this.dirty;
    if (!shouldBake && cameraChangedFromBaked) {
      if (this.cameraRefreshMs <= 0 || now - this._lastCameraBakeAt >= this.cameraRefreshMs) {
        shouldBake = true;
      } else if (
        this._hasSeenCamera &&
        this._matricesClose(this._prevSeenView, this.camera.matrixWorld, this.cameraEpsilon) &&
        this._matricesClose(this._prevSeenProjection, this.camera.projectionMatrix, this.cameraEpsilon)
      ) {
        // Camera settled after a throttled frame: snap immediately to exact AO.
        shouldBake = true;
      }
    }

    if (shouldBake) {
      super.render(renderer, writeBuffer, readBuffer);
      this.lastView.copy(this.camera.matrixWorld);
      this.lastProjection.copy(this.camera.projectionMatrix);
      this._lastCameraBakeAt = this.cameraRefreshMs > 0 ? now : -Infinity;
      this.dirty = false;
    }
    this._prevSeenView.copy(this.camera.matrixWorld);
    this._prevSeenProjection.copy(this.camera.projectionMatrix);
    this._hasSeenCamera = true;
    // Fuse GTAO's full-resolution copy and multiplicative blend into one pass.
    this.compositeMaterial.uniforms.tDiffuse.value = readBuffer.texture;
    this.compositeMaterial.uniforms.intensity.value = this.blendIntensity;
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.compositeQuad.render(renderer);
    renderer.autoClear = autoClear;
  }

  dispose() {
    this.compositeMaterial.dispose();
    this.compositeQuad.dispose();
    super.dispose();
  }
}
