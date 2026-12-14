// Opt-in, deterministic in-browser benchmark. Never included in production builds.
export function createBenchmark(renderer, interaction, container) {
  const inventory = {};
  interaction.productsGroup.traverse(obj => {
    if (!obj.isMesh || obj.userData.isDigitalOverlay || obj.userData.isHitProxy) return;
    let ancestor = obj;
    while (ancestor && !ancestor.userData.productId) ancestor = ancestor.parent;
    const id = ancestor?.userData.productId || 'unknown';
    const rec = inventory[id] ||= { meshes: 0, triangles: 0, instanced: 0, batched: 0, transparent: 0 };
    rec.meshes++;
    if (obj.isBatchedMesh) {
      for (let i = 0; i < obj.instanceCount; i++) {
        const range = obj.getGeometryRangeAt(obj.getGeometryIdAt(i));
        rec.triangles += (obj.geometry.index ? range.indexCount : range.vertexCount) / 3;
      }
    } else rec.triangles += (obj.geometry.index?.count ?? obj.geometry.attributes.position.count) / 3 * (obj.count || 1);
    rec.instanced += Number(!!obj.isInstancedMesh);
    rec.batched += Number(obj.name.startsWith('Batch_'));
    rec.transparent += Number(!!obj.material.transparent);
  });
  console.info('BAAZ_INVENTORY', JSON.stringify(inventory));
  const panel = document.createElement('div');
  panel.style.cssText = 'position:absolute;right:12px;top:12px;z-index:1000;background:#111e;color:white;padding:12px;font:12px monospace;max-width:520px;white-space:pre-wrap';
  const button = document.createElement('button');
  button.textContent = 'Run performance benchmark';
  const output = document.createElement('pre');
  panel.append(button, output);
  container.append(panel);
  for (const name of ['pointerdown', 'pointermove', 'pointerup']) panel.addEventListener(name, e => e.stopPropagation());
  const cases = ['parallax', 'scooter-rotation', 'hawkeye'];
  let running = false, frame = 0, caseIndex = 0, started = 0, lastTime = 0;
  let samples = [], results = [];
  renderer.info.autoReset = false;
  const gl = renderer.getContext();
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  let pending = [], activeQuery = null, gpuSamples = [];
  function clearQueries() {
    for (const item of pending) gl.deleteQuery(item.query);
    pending = [];
    gpuSamples = [];
  }
  button.onclick = () => {
    if (running) return;
    running = true; frame = 0; caseIndex = 0; results = []; samples = []; lastTime = 0;
    clearQueries();
    output.textContent = 'Warming up…';
    container.dispatchEvent(new PointerEvent('pointermove'));
  };
  return {
    get running() { return running; },
    begin(now) {
      if (!running) return;
      renderer.info.reset();
      started = performance.now();
      if (ext) {
        const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
        pending = pending.filter(item => {
          if (!gl.getQueryParameter(item.query, gl.QUERY_RESULT_AVAILABLE)) return true;
          if (!disjoint && item.measured) gpuSamples.push(gl.getQueryParameter(item.query, gl.QUERY_RESULT) / 1e6);
          gl.deleteQuery(item.query);
          return false;
        });
        if (pending.length < 8) {
          activeQuery = gl.createQuery();
          gl.beginQuery(ext.TIME_ELAPSED_EXT, activeQuery);
        }
      }
      interaction.pointerActive = false;
      interaction.rawParallax.set(0, 0);
      interaction.isDragging = false;
      const phase = cases[caseIndex];
      if (phase === 'parallax') {
        interaction.exitCenterStage();
        interaction.rawParallax.set(Math.sin(frame * 0.035) * 0.8, Math.cos(frame * 0.025) * 0.45);
      } else {
        interaction.activeId = phase === 'hawkeye' ? 'phone' : 'scooter';
        interaction.state = phase === 'hawkeye' ? 'SPOTLIGHTED' : 'CENTER_STAGE';
        interaction.stickySpotlight = phase === 'hawkeye';
        interaction.chargeProgress = 1;
        interaction.targetDragRotationY = phase === 'hawkeye' ? 0 : frame * 0.012;
      }
      if (frame > 599 && lastTime) samples.push({ interval: now - lastTime });
      lastTime = now;
    },
    end() {
      if (!running) return;
      if (activeQuery) {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        pending.push({ query: activeQuery, measured: frame > 599 });
        activeQuery = null;
      }
      if (frame > 599 && samples.length) Object.assign(samples.at(-1), {
        cpu: performance.now() - started,
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
      });
      frame++;
      if (frame < 720) return;
      const mean = key => samples.reduce((sum, s) => sum + s[key], 0) / samples.length;
      results.push({ scenario: cases[caseIndex], frames: samples.length,
        frameMs: +mean('interval').toFixed(2), cpuMs: +mean('cpu').toFixed(2),
        gpuMs: gpuSamples.length ? +(gpuSamples.reduce((a,b) => a+b,0)/gpuSamples.length).toFixed(2) : null,
        calls: Math.round(mean('calls')), triangles: Math.round(mean('triangles')) });
      console.info('BAAZ_BENCHMARK', JSON.stringify(results.at(-1)));
      output.textContent = JSON.stringify(results, null, 2);
      frame = 0; caseIndex++; samples = []; lastTime = 0; clearQueries();
      if (caseIndex === cases.length) {
        running = false;
        interaction.exitCenterStage();
        console.info('BAAZ_BENCHMARK_COMPLETE', JSON.stringify({ viewport: [container.clientWidth, container.clientHeight], dpr: renderer.getPixelRatio(), results }));
      }
    },
    dispose() { clearQueries(); panel.remove(); renderer.info.autoReset = true; },
  };
}
