import * as THREE from 'three';

const GLYPHS = [' ', '.', ':', '-', '=', '+', '0', '1', '/', '[', ']', '0', '1', '#', '%', '@'];

function createGlyphAtlasTexture() {
  const cellSize = 64;
  const count = GLYPHS.length;
  const canvas = document.createElement('canvas');
  canvas.width = cellSize * count;
  canvas.height = cellSize;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 46px "VT323", ui-monospace, Menlo, Consolas, monospace';

  GLYPHS.forEach((ch, idx) => {
    ctx.fillText(ch, idx * cellSize + cellSize * 0.5, cellSize * 0.53);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  return tex;
}

export class DigitalConstructEffect {
  constructor(targetEntries) {
    this.targetEntries = targetEntries;
    this.atlasTex = createGlyphAtlasTexture();

    this.digitalMaterial = new THREE.ShaderMaterial({
      transparent: false,
      depthWrite: true,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1.5,
      polygonOffsetUnits: -1.5,
      uniforms: {
        uAtlas: { value: this.atlasTex },
        uTime: { value: 0 },
        uMix: { value: 0 },
        uRevealY: { value: -0.25 },
        uPulseY: { value: -1.0 },
        uCoreColor: { value: new THREE.Color(0x030c1c) },
        uGlyphColor: { value: new THREE.Color(0x249eff) },
        uHeadColor: { value: new THREE.Color(0xd8f3ff) },
        uRimColor: { value: new THREE.Color(0x3cb8ff) },
        uScanColor: { value: new THREE.Color(0xff6a14) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec3 vViewDir;
        #include <batching_pars_vertex>

        void main() {
          #include <batching_vertex>
          vec4 localPos = vec4(position, 1.0);
          vec3 localNormal = normal;

          #ifdef USE_BATCHING
            localPos = batchingMatrix * localPos;
            mat3 bm = mat3(batchingMatrix);
            localNormal /= vec3(dot(bm[0], bm[0]), dot(bm[1], bm[1]), dot(bm[2], bm[2]));
            localNormal = bm * localNormal;
          #endif

          #ifdef USE_INSTANCING
            localPos = instanceMatrix * localPos;
            localNormal = mat3(instanceMatrix) * localNormal;
          #endif

          vec4 worldPos = modelMatrix * localPos;
          vWorldPos = worldPos.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * localNormal);

          vec4 mvPos = viewMatrix * worldPos;
          vViewDir = normalize(cameraPosition - worldPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uAtlas;
        uniform float uTime;
        uniform float uMix;
        uniform float uRevealY;
        uniform float uPulseY;
        uniform vec3 uCoreColor;
        uniform vec3 uGlyphColor;
        uniform vec3 uHeadColor;
        uniform vec3 uRimColor;
        uniform vec3 uScanColor;

        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec3 vViewDir;

        float hash11(float p) {
          p = fract(p * 0.1031);
          p *= p + 33.33;
          p *= p + p;
          return fract(p);
        }

        float hash12(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        void main() {
          // Vertical laser scan wipe: discard above reveal line so physical hardware stays seamlessly visible underneath
          if (vWorldPos.y > uRevealY + 0.08) discard;

          vec3 N = normalize(vWorldNormal);
          if (!gl_FrontFacing) N = -N;
          vec3 V = normalize(vViewDir);

          // 3D sculptural shading + Fresnel silhouette contour
          float ndotl = clamp(dot(N, normalize(vec3(-0.45, 0.78, 0.58))) * 0.5 + 0.5, 0.0, 1.0);
          float fresnel = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 2.1);

          // Screen-space cyber-blue binary / ASCII character grid
          float cellSize = 11.0;
          vec2 cellId = floor(gl_FragCoord.xy / cellSize);
          vec2 cellUv = fract(gl_FragCoord.xy / cellSize);

          float colRand = hash11(cellId.x + 17.3);
          float rainSpeed = 1.6 + colRand * 2.4;
          float dropPhase = fract(cellId.y * 0.042 + uTime * rainSpeed * 0.34 + colRand * 9.7);
          float trail = smoothstep(0.45, 0.985, dropPhase);
          float dropHead = smoothstep(0.955, 1.0, dropPhase);

          // Animated binary flicker + form-driven ASCII density
          float tick = floor(uTime * (4.5 + colRand * 4.0));
          float charNoise = hash12(cellId + vec2(tick, tick * 0.37));
          float density = clamp(ndotl * 0.58 + trail * 0.34 + fresnel * 0.30, 0.08, 0.99);
          float glyphBucket = clamp(floor((density * 0.72 + charNoise * 0.28) * 15.99), 1.0, 15.0);

          vec2 atlasUv = vec2((glyphBucket + cellUv.x) / 16.0, cellUv.y);
          float glyphMask = texture2D(uAtlas, atlasUv).r;

          // Subtle 3D world-space cyber lattice lines
          vec3 grid = abs(fract(vWorldPos * 14.0 - 0.5) - 0.5);
          float wire = 1.0 - smoothstep(0.0, 0.065, min(grid.x, min(grid.y, grid.z)));

          // Pure Baaz-orange activation wipe & periodic telemetry scan pulse + CRT scanline modulation
          float revealEdge = exp(-abs(vWorldPos.y - uRevealY) * 26.0) * (1.0 - smoothstep(0.97, 1.0, uMix));
          float scanBand = exp(-abs(vWorldPos.y - uPulseY) * 16.0);
          float scanCore = exp(-abs(vWorldPos.y - uPulseY) * 54.0);
          float telemetryScan = scanBand * 0.85 * smoothstep(0.55, 1.0, uMix);
          float crt = 0.91 + 0.09 * sin(gl_FragCoord.y * 1.35 - uTime * 6.0);

          vec3 col = uCoreColor;
          col += uGlyphColor * (wire * 0.22 + ndotl * 0.12);
          col += mix(uGlyphColor, uHeadColor, dropHead * 0.85) * glyphMask * (0.50 + trail * 0.95 + ndotl * 0.35);
          col += uRimColor * (fresnel * 0.78);
          col *= crt;
          col += uScanColor * (revealEdge * 1.45 + telemetryScan);
          col += uHeadColor * (scanCore * 0.65 * smoothstep(0.55, 1.0, uMix));

          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }
      `,
    });

    this.overlayMeshes = [];
    this._attachedSources = new WeakSet();

    const sourceMeshes = [];
    for (const entry of this.targetEntries) {
      if (!entry?.group) continue;
      entry.group.traverse((obj) => {
        if (!obj.isMesh || obj.userData?.isHitProxy || obj.userData?.isDigitalOverlay) return;
        sourceMeshes.push(obj);
      });
    }

    for (const src of sourceMeshes) {
      this._attachMeshOverlay(src);
    }

    this.digitalMix = 0;
    this.elapsed = 0;
    this.activeLastFrame = false;
    this.activationTime = 0;
    this.frameChanged = false;
    this.isOverlayVisible = false;
  }

  _attachMeshOverlay(src) {
    if (this._attachedSources.has(src)) return;
    this._attachedSources.add(src);
    let overlay;
    if (src.isBatchedMesh) {
      overlay = src.clone();
      overlay.material = this.digitalMaterial;
      overlay.position.set(0, 0, 0);
      overlay.rotation.set(0, 0, 0);
      overlay.scale.set(1, 1, 1);
    } else if (src.isInstancedMesh) {
      overlay = new THREE.InstancedMesh(src.geometry, this.digitalMaterial, src.count);
      overlay.instanceMatrix = src.instanceMatrix;
    } else {
      overlay = new THREE.Mesh(src.geometry, this.digitalMaterial);
    }

    overlay.name = `${src.name || 'mesh'}_digital`;
    overlay.castShadow = false;
    overlay.receiveShadow = false;
    overlay.visible = this.isOverlayVisible;
    // Opaque revealed pixels write depth first so covered PBR fragments can be rejected.
    overlay.renderOrder = -1;
    overlay.frustumCulled = src.frustumCulled;
    overlay.userData.isDigitalOverlay = true;
    src.add(overlay);
    this.overlayMeshes.push(overlay);
  }

  attachRoot(rootObj) {
    if (!rootObj) return;
    const sources = [];
    rootObj.traverse((obj) => {
      if (!obj.isMesh || obj.userData?.isHitProxy || obj.userData?.isDigitalOverlay) return;
      sources.push(obj);
    });
    for (const src of sources) {
      this._attachMeshOverlay(src);
    }
  }

  _setOverlayVisibility(visible) {
    if (this.isOverlayVisible === visible) return;
    for (const mesh of this.overlayMeshes) {
      mesh.visible = visible;
    }
    this.isOverlayVisible = visible;
  }

  update(dt, isActive) {
    this.elapsed += dt;
    const target = isActive ? 1 : 0;
    const speed = isActive ? 5.2 : 6.0;
    const previousMix = this.digitalMix;

    this.digitalMix += (target - this.digitalMix) * (1 - Math.exp(-speed * dt));
    if (Math.abs(this.digitalMix - target) < 0.002) {
      this.digitalMix = target;
    }

    if (isActive && !this.activeLastFrame) this.activationTime = 0;
    this.activeLastFrame = isActive;
    if (isActive) this.activationTime += dt;

    const active = this.digitalMix > 0.005;
    this._setOverlayVisibility(active);
    this.frameChanged = previousMix !== this.digitalMix;

    if (active) {
      // Initial reveal wipe followed by periodic upward laser scanline sweeps every 3.2s
      const cycle = this.activationTime % 3.2;
      const scanning = isActive && cycle < 1.35;
      const shaderTime = scanning ? this.elapsed : Math.floor(this.elapsed * 15) / 15;
      this.frameChanged ||= this.digitalMaterial.uniforms.uTime.value !== shaderTime;
      this.digitalMaterial.uniforms.uTime.value = shaderTime;
      this.digitalMaterial.uniforms.uMix.value = this.digitalMix;
      this.digitalMaterial.uniforms.uRevealY.value = THREE.MathUtils.lerp(
        -0.25,
        2.45,
        this.digitalMix,
      );
      this.digitalMaterial.uniforms.uPulseY.value = scanning
        ? -0.25 + (cycle / 1.35) * 2.75 : 4.0;
    }

    return this.digitalMix;
  }

  dispose() {
    for (const mesh of this.overlayMeshes) {
      mesh.parent?.remove(mesh);
      if (mesh.isBatchedMesh || mesh.isInstancedMesh) mesh.dispose();
    }
    this.overlayMeshes = [];
    this.atlasTex.dispose();
    this.digitalMaterial.dispose();
  }
}
