import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const browser = await chromium.launch({
  executablePath: process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
});
const base = process.env.BASE_URL || 'http://127.0.0.1:5187/';
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const query of [
    '?scene=stationworld&station=XMK&start=street',
    '?scene=concourse&station=CJC',
    '?scene=ride&from=XL&to=CJC',
  ]) {
    await page.goto(new URL(query, base).href, { waitUntil: 'load', timeout: 90000 });
    await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
    await page.waitForFunction(() => window.__gzl1Stats?.calls > 0, null, { timeout: 30000 });
    const stats = await page.evaluate(() => ({ scene: window.gzl1.current.id, stats: window.__gzl1Stats }));
    assert.ok(stats.stats.fps > 0 && stats.stats.fps < 1000);
    assert.ok(stats.stats.cpuMs >= 0 && stats.stats.p95 > 0);
    console.log(JSON.stringify(stats));
    if (!query.includes('stationworld')) continue;
    const fx = await page.evaluate(() => {
      const engine = window.gzl1.engine;
      const app = window.gzl1;
      const savedUpdate = engine.onUpdate;
      engine.onUpdate = () => {};
      const state = () => ({
        dofAllocated: !!engine.bokehPass,
        dof: engine.bokehPass?.enabled ?? false,
        ssao: engine.ssaoPass?.enabled ?? false,
        bloom: engine.bloomPass?.enabled ?? false,
        bloomGrade: engine.gradePass?.uniforms.uBloom.value,
      });
      engine.setCityPost(true);
      engine.setQuality('high');
      const defaults = state();
      engine.setPostFX({ ssao: false, bloom: false });
      engine.setQuality('medium'); engine.setQuality('high');
      const rebuilt = state();
      engine.setPostFX({ dof: true });
      const enabled = state();
      for (let i = 0; i < 13; i++) engine.render(0, 0.1);
      const still = state();
      engine.camera.rotation.y += 0.02;
      engine.render(0, 1 / 60);
      const moving = state();
      engine.setPostFX({ dof: false });
      const disabled = state();
      engine.onUpdate = savedUpdate;
      engine.setPostFX({ ssao: true, bloom: true });
      engine.setQuality('medium');
      return { defaults, rebuilt, enabled, still, moving, disabled, autoReset: engine.renderer.info.autoReset, scene: app.current.id };
    });
    assert.equal(fx.defaults.dofAllocated, false);
    assert.equal(fx.rebuilt.ssao, false);
    assert.equal(fx.rebuilt.bloom, false);
    assert.equal(fx.rebuilt.bloomGrade, 0);
    assert.equal(fx.enabled.dofAllocated, true);
    assert.equal(fx.enabled.dof, false);
    assert.equal(fx.still.dof, true);
    assert.equal(fx.moving.dof, false);
    assert.equal(fx.disabled.dofAllocated, false);
    assert.equal(fx.autoReset, false);
    console.log(JSON.stringify({ postFX: fx }));
  }
  assert.deepEqual(errors, []);
  console.log('PASS: three scene deep links, frame metrics and post-FX lifecycle');
} finally {
  await browser.close();
}
