import { Matrix4, BatchedMesh } from 'three';

// Lossless draw-call reduction for static, opaque CAD parts only.
// Keep animated, mirrored, transparent, multi-material and morph meshes intact.
export function batchStaticMeshes(root) {
  root.updateWorldMatrix(true, true);
  const inverse = new Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  root.traverse(obj => {
    if (!obj.isMesh || obj.isSkinnedMesh || obj.isBatchedMesh || obj.instanceColor || obj.children.length ||
        !obj.visible || Array.isArray(obj.material) || obj.material.transparent ||
        obj.geometry.morphAttributes.position || obj.geometry.morphAttributes.normal ||
        obj.geometry.drawRange.start !== 0 || obj.geometry.drawRange.count !== Infinity) return;
    const matrix = new Matrix4().multiplyMatrices(inverse, obj.matrixWorld);
    if (matrix.determinant() <= 0) return;
    if (obj.isInstancedMesh) {
      const instance = new Matrix4();
      for (let i = 0; i < obj.count; i++) {
        obj.getMatrixAt(i, instance);
        if (instance.determinant() <= 0) return;
      }
    }
    const attributes = Object.entries(obj.geometry.attributes).sort(([a], [b]) => a.localeCompare(b))
      .map(([name, a]) => `${name}:${a.itemSize}:${a.normalized}:${a.array?.constructor.name}`).join('|');
    const key = `${obj.material.uuid}:${!!obj.geometry.index}:${obj.castShadow}:${obj.receiveShadow}:${attributes}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push({ obj, matrix });
  });
  const retiredGeometries = new Set();
  for (const bucket of buckets.values()) {
    if (bucket.length < 2) continue;
    const geometries = [...new Set(bucket.map(({ obj }) => obj.geometry))];
    const maxInstances = bucket.reduce((sum, { obj }) => sum + (obj.isInstancedMesh ? obj.count : 1), 0);
    const vertices = geometries.reduce((sum, g) => sum + g.attributes.position.count, 0);
    const indices = geometries.reduce((sum, g) => sum + (g.index?.count ?? 0), 0);
    const source = bucket[0].obj;
    const mesh = new BatchedMesh(maxInstances, vertices, indices, source.material);
    // Each product is compact and opaque: no per-instance sorting or culling
    // is needed. The product's overall bounds still participate in culling.
    mesh.sortObjects = false;
    mesh.perObjectFrustumCulled = false;
    const ids = new Map(geometries.map(g => [g, mesh.addGeometry(g)]));
    const instanceMatrix = new Matrix4();
    for (const { obj, matrix } of bucket) {
      for (let i = 0; i < (obj.isInstancedMesh ? obj.count : 1); i++) {
        if (obj.isInstancedMesh) {
          obj.getMatrixAt(i, instanceMatrix);
          instanceMatrix.premultiply(matrix);
        } else instanceMatrix.copy(matrix);
        const id = mesh.addInstance(ids.get(obj.geometry));
        mesh.setMatrixAt(id, instanceMatrix);
      }
    }
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    mesh.name = `Batch_${source.material.name}`;
    mesh.castShadow = source.castShadow;
    mesh.receiveShadow = source.receiveShadow;
    mesh.userData = { ...source.userData };
    root.add(mesh);
    for (const { obj } of bucket) {
      obj.removeFromParent();
      if (obj.isInstancedMesh) obj.dispose();
      retiredGeometries.add(obj.geometry);
    }
  }
  // A GLB may share one geometry between multiple nodes. Dispose only after
  // confirming it is no longer referenced by an unbatched mesh.
  root.traverse(obj => { if (obj.isMesh) retiredGeometries.delete(obj.geometry); });
  retiredGeometries.forEach(g => g.dispose());
}
