import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { RectAreaLightTexturesLib } from 'three/addons/lights/RectAreaLightTexturesLib.js';
import assert from 'node:assert/strict';
import { Group, Scene, Mesh, InstancedMesh, BoxGeometry, MeshStandardMaterial, Matrix4, PerspectiveCamera, Box3 } from 'three';
import { batchStaticMeshes } from '../src/scene/batchStaticMeshes.js';
import { CachedGTAOPass } from '../src/scene/CachedGTAOPass.js';
import { resolveQualityTier } from '../src/config/quality.js';

test('batching preserves world-space bounds, instance transforms, geometry and materials', () => {
  const root = new Group();
  root.position.set(3, 2, -4);
  root.rotation.y = 0.4;
  const material = new MeshStandardMaterial();
  const geometry = new BoxGeometry(1, 2, 3);
  const first = new InstancedMesh(geometry, material, 2);
  first.setMatrixAt(0, new Matrix4().makeTranslation(-2, 0, 0));
  first.setMatrixAt(1, new Matrix4().makeTranslation(2, 0, 0));
  const second = new Mesh(geometry, material);
  second.position.z = 4;
  root.add(first, second);
  const before = new Box3().setFromObject(root);
  const expectedMatrices = [
    first.matrixWorld.clone().multiply(new Matrix4().makeTranslation(-2, 0, 0)),
    first.matrixWorld.clone().multiply(new Matrix4().makeTranslation(2, 0, 0)),
    second.matrixWorld.clone(),
  ];
  batchStaticMeshes(root);
  assert.equal(root.children.length, 1);
  const batch = root.children[0];
  assert.ok(batch.isBatchedMesh);
  assert.equal(batch.material, material);
  assert.equal(batch.geometry.index.count, geometry.index.count);
  const transform = new Matrix4();
  for (let i = 0; i < 3; i++) {
    batch.getMatrixAt(i, transform).premultiply(root.matrixWorld);
    assert.ok(transform.elements.every((v, j) => Math.abs(v - expectedMatrices[i].elements[j]) < 1e-6));
  }
  const after = new Box3().setFromObject(root);
  // Aggregating local boxes before rotating can enlarge the enclosing AABB;
  // it must remain conservative, while the exact transforms above stay equal.
  assert.ok(after.expandByScalar(1e-6).containsBox(before));
  batch.dispose(); material.dispose();
});

test('batching leaves transparent and mirrored meshes intact', () => {
  const root = new Group();
  const geometry = new BoxGeometry();
  const transparent = new MeshStandardMaterial({ transparent: true, opacity: 0.2 });
  const opaque = new MeshStandardMaterial();
  const glass = new Mesh(geometry, transparent);
  const mirrored = new Mesh(geometry, opaque);
  mirrored.scale.x = -1;
  const instances = new InstancedMesh(geometry, opaque, 1);
  instances.setMatrixAt(0, new Matrix4().makeScale(-1, 1, 1));
  root.add(glass, mirrored, instances);
  batchStaticMeshes(root);
  assert.deepEqual(root.children, [glass, mirrored, instances]);
  geometry.dispose(); transparent.dispose(); opaque.dispose(); instances.dispose();
});

test('AO reuses stationary geometry but invalidates for camera, resize and explicit geometry changes', () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1.5, 0.1, 60);
  camera.position.z = 8;
  camera.updateMatrixWorld();
  const pass = new CachedGTAOPass(scene, camera, 32, 32);
  let normalPasses = 0, fullscreenPasses = 0, composites = 0;
  pass._renderOverride = () => normalPasses++;
  pass._renderPass = () => fullscreenPasses++;
  pass.compositeQuad.render = () => composites++;
  const renderer = { autoClear: true, setRenderTarget() {} };
  const render = () => pass.render(renderer, {}, { texture: {} });
  render(); render();
  assert.equal(normalPasses, 1);
  assert.equal(fullscreenPasses, 2);
  assert.equal(composites, 2);
  pass.blendIntensity = 0.5;
  render();
  assert.equal(normalPasses, 1);
  camera.position.x = 1; camera.updateMatrixWorld(); render();
  pass.invalidate(); render();
  pass.setSize(64, 64); render();
  assert.equal(normalPasses, 4);
  assert.equal(renderer.autoClear, true);
  pass.dispose();
});

test('non-solid digital and light-shaft effects are excluded from AO and visibility is restored', () => {
  const scene = new Scene();
  const shell = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  shell.userData.isDigitalOverlay = true;
  scene.add(shell);
  const pass = new CachedGTAOPass(scene, new PerspectiveCamera(), 16, 16);
  pass._overrideVisibility();
  assert.equal(shell.visible, false);
  pass._restoreVisibility();
  assert.equal(shell.visible, true);
  pass.dispose(); shell.geometry.dispose(); shell.material.dispose();
});

test('studio area-light assets match the installed renderer tables byte for byte', async () => {
  RectAreaLightTexturesLib.init();
  for (const precision of ['FLOAT', 'HALF']) {
    const expected = [1, 2].map(i =>
      Buffer.from(RectAreaLightTexturesLib[`LTC_${precision}_${i}`].image.data.buffer));
    const path = new URL(`../public/env/area-light-${precision.toLowerCase()}.bin`, import.meta.url);
    assert.deepEqual(await readFile(path), Buffer.concat(expected));
  }
});

test('quality tier resolver assigns high, medium, and low caps deterministically', () => {
  const high = resolveQualityTier({
    mobile: false,
    limitedGpu: false,
    rendererName: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070)',
    maxTextureSize: 16384,
  });
  assert.equal(high.tier, 'high');
  assert.equal(high.keyShadowSize, 2048);
  assert.equal(high.pauseReflectorOnMorph, false);
  assert.equal(high.cameraRefreshMs, 32);

  const medium = resolveQualityTier({
    mobile: true,
    limitedGpu: false,
    rendererName: 'Apple GPU',
    maxTextureSize: 8192,
  });
  assert.equal(medium.tier, 'medium');
  assert.equal(medium.pixelBudget, 950_000);
  assert.equal(medium.pauseReflectorOnMorph, true);
  assert.equal(medium.cameraRefreshMs, 55);

  const low = resolveQualityTier({
    mobile: true,
    limitedGpu: true,
    rendererName: 'Adreno (TM) 506',
    maxTextureSize: 4096,
  });
  assert.equal(low.tier, 'low');
  assert.equal(low.keyShadowSize, 512);
  assert.equal(low.enableSubtleCA, false);
  assert.equal(low.cameraRefreshMs, 75);
});

test('AO cache ignores sub-epsilon camera tremor while invalidating on real motion', () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1.5, 0.1, 60);
  camera.position.z = 8;
  camera.updateMatrixWorld();
  const pass = new CachedGTAOPass(scene, camera, 32, 32, { cameraEpsilon: 0.002 });
  let normalPasses = 0;
  pass._renderOverride = () => normalPasses++;
  pass._renderPass = () => {};
  pass.compositeQuad.render = () => {};
  const renderer = { autoClear: true, setRenderTarget() {} };

  pass.render(renderer, {}, { texture: {} });
  assert.equal(normalPasses, 1);

  camera.position.x = 0.0005;
  camera.updateMatrixWorld();
  pass.render(renderer, {}, { texture: {} });
  assert.equal(normalPasses, 1);

  camera.position.x = 0.25;
  camera.updateMatrixWorld();
  pass.render(renderer, {}, { texture: {} });
  assert.equal(normalPasses, 2);
  pass.dispose();
});

test('AO cache throttles rapid camera updates and snaps when camera settles', async () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1.5, 0.1, 60);
  camera.position.z = 8;
  camera.updateMatrixWorld();
  const pass = new CachedGTAOPass(scene, camera, 32, 32, { cameraEpsilon: 0, cameraRefreshMs: 80 });
  let normalPasses = 0;
  pass._renderOverride = () => normalPasses++;
  pass._renderPass = () => {};
  pass.compositeQuad.render = () => {};
  const renderer = { autoClear: true, setRenderTarget() {} };

  pass.render(renderer, {}, { texture: {} });
  assert.equal(normalPasses, 1);

  camera.position.x = 0.3;
  camera.updateMatrixWorld();
  pass.render(renderer, {}, { texture: {} });
  assert.equal(normalPasses, 1);

  pass.render(renderer, {}, { texture: {} });
  assert.equal(normalPasses, 2);

  pass.invalidate();
  pass.render(renderer, {}, { texture: {} });
  assert.equal(normalPasses, 3);
  pass.dispose();
});
