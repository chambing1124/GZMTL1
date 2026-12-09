import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';

const output = process.env.PROFILE_OUT || 'igpu-profile.json';
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu'],
});
const report = { label: process.env.PROFILE_LABEL || 'profile', viewport: [1280, 720], cases: [], errors: [] };
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });
  page.on('pageerror', e => report.errors.push(e.message));
  await page.goto((process.env.BASE_URL || 'http://127.0.0.1:5187/') + '?scene=stationworld&station=XMK&start=street', { timeout: 120000 });
  await page.waitForFunction(() => window.__gzl1Ready && window.gzl1.current?.id === 'stationworld', null, { timeout: 120000 });
  await page.waitForTimeout(5000);
  report.audit = await page.evaluate(() => {
    const e = window.gzl1.engine, gl = e.renderer.getContext(), debug = gl.getExtension('WEBGL_debug_renderer_info');
    const shadows = [], textures = new Map(), baked = [], lights = [];
    e.scene.updateMatrixWorld(true);
    e.scene.traverse(o => {
      if (o.isLight) lights.push({ type: o.type, intensity: o.intensity, visible: o.visible });
      if (o.isLight && o.castShadow) shadows.push({ name: o.name, size: o.shadow.mapSize.toArray(), actual: o.shadow.map ? [o.shadow.map.width, o.shadow.map.height] : null });
      if (o.isMesh) {
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) for (const t of Object.values(m)) if (t?.isTexture) {
          const image = t.image;
          textures.set(t.uuid, { width: image?.width || 0, height: image?.height || 0, anisotropy: t.anisotropy, canvas: !!t.isCanvasTexture });
        }
        if (o.name.startsWith('baked_') && o.geometry) {
          o.geometry.computeBoundingBox();
          const b = o.geometry.boundingBox;
          baked.push({ name: o.name, min: b.min.toArray(), max: b.max.toArray(), triangles: (o.geometry.index?.count || o.geometry.attributes.position.count) / 3 });
        }
      }
    });
    return { renderer: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), gpuTimer: !!gl.getExtension('EXT_disjoint_timer_query_webgl2'), detectedQuality: e.quality, shadows, lights, textures: [...textures.values()].sort((a,b) => b.width*b.height-a.width*a.height), baked };
  });
  console.log(JSON.stringify({ renderer: report.audit.renderer, gpuTimer: report.audit.gpuTimer, lights: report.audit.lights.length, shadows: report.audit.shadows }));
  for (const config of [
    { name: 'low', quality: 'low' }, { name: 'medium', quality: 'medium' },
    { name: 'medium-noBloom', quality: 'medium', bloom: false },
    { name: 'high', quality: 'high' }, { name: 'high-noSSAO', quality: 'high', ssao: false },
    { name: 'high-noBloom', quality: 'high', bloom: false },
    { name: 'high-noGrade', quality: 'high', grade: false },
    ...(process.env.PROFILE_EXTRA ? [{ name: 'high-still', quality: 'high', motion: false }] : []),
  ]) {
    await page.evaluate(config => {
      const e = window.gzl1.engine;
      e.setQuality(config.quality);
      e.setPostFX({ ssao: config.ssao !== false, bloom: config.bloom !== false, dof: false });
      if (config.grade === false && e.gradePass) e.gradePass.enabled = false;
      e.resolutionGovernor.next = (_frame, scale) => scale; // fixed scale A/B; no automatic adjustment
    }, config);
    await page.waitForTimeout(2500);
    const result = await page.evaluate(async ({ duration, motion }) => {
      const app = window.gzl1, e = app.engine, gl = e.renderer.getContext();
      const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      const gpu = {}, cpu = {}, pending = [], restorers = [];
      const poll = () => {
        const disjoint = ext && gl.getParameter(ext.GPU_DISJOINT_EXT);
        for (let i = pending.length - 1; i >= 0; i--) {
          const p = pending[i];
          if (disjoint || gl.getQueryParameter(p.query, gl.QUERY_RESULT_AVAILABLE)) {
            if (!disjoint) (gpu[p.name] ??= []).push(gl.getQueryParameter(p.query, gl.QUERY_RESULT) / 1e6);
            gl.deleteQuery(p.query); pending.splice(i, 1);
          }
        }
      };
      const passes = e.composer?.passes || [];
      for (const [i, pass] of passes.entries()) {
        const name = pass === e.renderPass ? 'scene' : pass === e.ssaoPass ? 'ssao' : pass === e.bloomPass ? 'bloom' : pass === e.gradePass ? 'grade' : `pass-${i}`;
        const original = pass.render;
        pass.render = function (...args) {
          const query = ext && pending.length < 120 ? gl.createQuery() : null;
          if (query) gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
          const start = performance.now();
          try { return original.apply(this, args); }
          finally {
            (cpu[name] ??= []).push(performance.now() - start);
            if (query) { gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push({ query, name }); }
          }
        };
        restorers.push(() => { pass.render = original; });
      }
      // Two rAFs: sample only after a completed frame; Engine owns the once-per-frame reset.
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const frames = [], calls = [], triangles = [], y = app.player.yaw;
      let last = performance.now(), start = last;
      while (performance.now() - start < duration) {
        const now = await new Promise(requestAnimationFrame);
        frames.push(now - last); last = now;
        calls.push(e.renderer.info.render.calls); triangles.push(e.renderer.info.render.triangles);
        if (motion) app.player.yaw = y + Math.sin((now - start) / 1000) * 0.6;
        poll();
      }
      app.player.yaw = y;
      restorers.forEach(f => f());
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      poll(); pending.forEach(p => gl.deleteQuery(p.query));
      const mean = a => a.length ? a.reduce((x,y) => x+y,0)/a.length : null;
      const sorted = frames.filter(x => x > 0).sort((a,b) => a-b);
      const q = p => sorted[Math.ceil(sorted.length*p)-1];
      return {
        frames: sorted.length, p50: q(.5), p95: q(.95), p99: q(.99),
        calls: mean(calls), callsMax: Math.max(...calls), triangles: mean(triangles),
        dpr: e.renderer.getPixelRatio(), scale: e.dynamicScale, ssaoSize: e.ssaoPass ? [e.ssaoPass.width,e.ssaoPass.height] : null,
        ssaoSamples: e.ssaoPass?.kernel.length ?? 0,
        passGpuMs: Object.fromEntries(Object.entries(gpu).map(([k,v]) => [k,mean(v)])),
        passCpuMs: Object.fromEntries(Object.entries(cpu).map(([k,v]) => [k,mean(v)])),
        shadowSizes: (() => { const a=[]; e.scene.traverse(o=> { if(o.isLight&&o.castShadow) a.push(o.shadow.mapSize.toArray()); }); return a; })(),
      };
    }, { duration: Number(process.env.PROFILE_MS || 6000), motion: config.motion !== false });
    report.cases.push({ ...config, ...result });
    writeFileSync(output, JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ name: config.name, ...result }));
  }
  writeFileSync(output, JSON.stringify(report, null, 2));
} finally { await browser.close(); }
