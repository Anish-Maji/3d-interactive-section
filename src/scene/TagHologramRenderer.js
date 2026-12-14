import * as THREE from 'three';

const HOLOGRAM_PRODUCTS = ['scooter', 'swapStation', 'battery'];

function createHologramMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vLocalNormPos;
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
        vLocalNormPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * localNormal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      varying vec3 vLocalNormPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        if (uOpacity <= 0.004) discard;
        vec3 N = normalize(vWorldNormal);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(vViewDir);

        float fresnel = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 1.65);

        // Crisp 3D holographic wireframe/lattice grid + horizontal scanline sweep
        vec3 grid = abs(fract(vLocalNormPos * 16.0 - 0.5) - 0.5);
        float wire = 1.0 - smoothstep(0.0, 0.085, min(grid.x, min(grid.y, grid.z)));
        float scan = 0.72 + 0.28 * sin(vLocalNormPos.y * 62.0 - uTime * 4.5);
        float pulse = exp(-abs(fract(uTime * 0.42) * 1.4 - 0.7 - vLocalNormPos.y) * 9.0);

        // Subtle additive cyan+amber hologram matching HAWK AI HUD reference
        vec3 cyanCore = vec3(0.08, 0.58, 0.96);
        vec3 cyanEdge = vec3(0.36, 0.94, 1.0);
        vec3 amberRim = vec3(1.0, 0.48, 0.10);
        float topAccent = smoothstep(0.12, 0.48, vLocalNormPos.y) * fresnel;
        float bottomGlow = exp(-(vLocalNormPos.y + 0.46) * 12.0);

        vec3 col = cyanCore * (0.34 + 0.40 * wire) * scan;
        col += cyanEdge * (fresnel * 1.05 + wire * 0.28 + pulse * 0.42);
        col += amberRim * (topAccent * 0.95 + bottomGlow * 0.50);

        float alpha = clamp((0.24 + fresnel * 0.78 + wire * 0.22 + pulse * 0.24) * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(col * uOpacity, alpha);
      }
    `,
  });
}

function createSparkMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute float aSeed;
      varying float vPulse;

      void main() {
        vec3 p = position;
        p.y += sin(uTime * 1.8 + aSeed * 6.2831) * 0.03;
        vPulse = 0.55 + 0.45 * sin(uTime * 3.4 + aSeed * 12.566);
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(2.8 + vPulse * 2.2, 2.0, 5.5);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vPulse;

      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float a = (1.0 - smoothstep(0.1, 0.5, d)) * vPulse * uOpacity;
        gl_FragColor = vec4(0.45, 0.95, 1.0, a);
      }
    `,
  });
}

function cloneHologramBranch(src, material) {
  if (src.userData?.isHitProxy || src.userData?.isDigitalOverlay) return null;

  let node = null;
  if (src.isBatchedMesh) {
    node = src.clone();
    node.material = material;
  } else if (src.isInstancedMesh) {
    node = new THREE.InstancedMesh(src.geometry, material, src.count);
    node.instanceMatrix = src.instanceMatrix;
  } else if (src.isMesh) {
    node = new THREE.Mesh(src.geometry, material);
  } else {
    node = new THREE.Group();
  }

  node.name = src.name;
  node.position.copy(src.position);
  node.quaternion.copy(src.quaternion);
  node.scale.copy(src.scale);
  node.castShadow = false;
  node.receiveShadow = false;
  node.frustumCulled = false;

  for (const child of src.children) {
    const clonedChild = cloneHologramBranch(child, material);
    if (clonedChild) node.add(clonedChild);
  }
  return node;
}

function createHologramNodes(boxSize, count = 24) {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  let seed = 9187;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (rand() - 0.5) * Math.max(0.35, boxSize.x);
    positions[i * 3 + 1] = (rand() - 0.5) * Math.max(0.35, boxSize.y);
    positions[i * 3 + 2] = (rand() - 0.5) * Math.max(0.35, boxSize.z);
    seeds[i] = rand();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  return geo;
}

export class TagHologramRenderer {
  constructor(modelEntries) {
    this.holoMaterial = createHologramMaterial();
    this.sparkMaterial = createSparkMaterial();
    this.camera = new THREE.PerspectiveCamera(30, 248 / 164, 0.1, 12);
    this.camera.position.set(0, 0.22, 2.08);
    this.camera.lookAt(0, 0, 0);

    this.slots = new Map();
    this._prevViewport = new THREE.Vector4();
    this._prevScissor = new THREE.Vector4();
    this._disposables = [];

    for (const id of HOLOGRAM_PRODUCTS) {
      const entry = modelEntries[id];
      const srcRoot = entry?.v2Root;
      if (!srcRoot) continue;

      const clone = cloneHologramBranch(srcRoot, this.holoMaterial);
      if (!clone) continue;

      clone.position.set(0, 0, 0);
      clone.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(clone);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const xzDiag = Math.hypot(size.x, size.z);
      const effH = Math.max(0.001, size.y + 0.10 * xzDiag);
      const effW = Math.max(0.001, xzDiag);
      const fitScale = Math.min(1.04 / effH, 1.82 / effW);

      const modelWrap = new THREE.Group();
      modelWrap.add(clone);
      clone.scale.multiplyScalar(fitScale);
      clone.position.copy(center).multiplyScalar(-fitScale);

      const spinPivot = new THREE.Group();
      spinPivot.add(modelWrap);

      const pointsGeo = createHologramNodes(size.multiplyScalar(fitScale), 24);
      const points = new THREE.Points(pointsGeo, this.sparkMaterial);
      spinPivot.add(points);
      this._disposables.push(pointsGeo);

      clone.traverse((obj) => {
        if (obj.isBatchedMesh) this._disposables.push(obj);
      });

      const slotScene = new THREE.Scene();
      slotScene.add(spinPivot);
      this.slots.set(id, { scene: slotScene, pivot: spinPivot, angle: id === 'scooter' ? 0.5 : 0.0 });
    }
  }

  update(dt, digitalMix) {
    if (digitalMix <= 0.005) return;
    this.holoMaterial.uniforms.uTime.value += dt;
    this.holoMaterial.uniforms.uOpacity.value = digitalMix;
    this.sparkMaterial.uniforms.uTime.value += dt;
    this.sparkMaterial.uniforms.uOpacity.value = digitalMix;

    for (const slot of this.slots.values()) {
      slot.angle += dt * 0.58;
      slot.pivot.rotation.y = slot.angle;
    }
  }

  render(renderer, containerRect, holoRects, digitalMix) {
    if (digitalMix <= 0.05 || !holoRects || holoRects.size === 0 || !containerRect) return;

    renderer.getViewport(this._prevViewport);
    renderer.getScissor(this._prevScissor);
    const prevScissorTest = renderer.getScissorTest();
    const prevAutoClear = renderer.autoClear;

    renderer.autoClear = false;
    renderer.setScissorTest(true);

    const ch = containerRect.height;
    for (const [id, r] of holoRects.entries()) {
      const slot = this.slots.get(id);
      if (!slot || r.width <= 4 || r.height <= 4) continue;

      const x = Math.round(r.left);
      const y = Math.round(ch - (r.top + r.height));
      const w = Math.round(r.width);
      const h = Math.round(r.height);
      if (w <= 0 || h <= 0) continue;

      const aspect = w / h;
      if (Math.abs(this.camera.aspect - aspect) > 1e-3) {
        this.camera.aspect = aspect;
        this.camera.updateProjectionMatrix();
      }

      renderer.setViewport(x, y, w, h);
      renderer.setScissor(x, y, w, h);
      renderer.clearDepth();
      renderer.render(slot.scene, this.camera);
    }

    renderer.setViewport(this._prevViewport);
    renderer.setScissor(this._prevScissor);
    renderer.setScissorTest(prevScissorTest);
    renderer.autoClear = prevAutoClear;
  }

  dispose() {
    for (const item of this._disposables) {
      item?.dispose?.();
    }
    this._disposables.length = 0;
    this.holoMaterial.dispose();
    this.sparkMaterial.dispose();
  }
}
