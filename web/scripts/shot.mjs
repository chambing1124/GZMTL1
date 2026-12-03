// Headless screenshot helper (Microsoft Edge via playwright-core; no browser download needed).
//   node scripts/shot.mjs "<url or ?query>" out.png [--w 1600] [--h 900] [--wait 6000] [--dpr 1]
// Waits for window.__gzl1Ready (set by debug deep links) or the --wait timeout, then captures.
// Prints browser console errors so agents can debug without a visible window.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf('--' + k);
  return i >= 0 ? args[i + 1] : d;
};
let url = args[0] || '/';
const out = resolve(args[1] || 'shot.png');
if (!/^https?:/.test(url)) url = 'http://localhost:5173/' + url.replace(/^\//, '');
const W = Number(opt('w', 1600)), H = Number(opt('h', 900));
const wait = Number(opt('wait', 8000));
const dpr = Number(opt('dpr', 1));

const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-webgl', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: dpr });
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
page.on('response', (r) => { if (r.status() >= 400) errors.push(`[http ${r.status()}] ${r.url()}`); });
const t0 = Date.now();
await page.goto(url, { waitUntil: 'load' });
try {
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: wait });
  await page.waitForTimeout(Number(opt('settle', 1500)));
} catch {
  /* timeout: capture whatever is there */
}
const fps = await page.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else res(Math.round((n * 1000) / (performance.now() - t0))); }; requestAnimationFrame(f); }));
const info = await page.evaluate(() => {
  const r = window.gzl1?.engine?.renderer;
  const gl = r?.getContext?.();
  const dbg = gl?.getExtension?.('WEBGL_debug_renderer_info');
  // measure one direct scene render (the composer's last pass would only report 1 call)
  let calls, triangles;
  if (r && window.gzl1?.engine) {
    r.info.autoReset = false;
    r.info.reset();
    r.render(window.gzl1.engine.scene, window.gzl1.engine.camera);
    calls = r.info.render.calls;
    triangles = r.info.render.triangles;
    r.info.autoReset = true;
  }
  return {
    ready: !!window.__gzl1Ready,
    gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'n/a',
    calls,
    triangles,
    textures: r?.info?.memory?.textures,
    geometries: r?.info?.memory?.geometries,
  };
});
mkdirSync(dirname(out), { recursive: true });
await page.screenshot({ path: out });
console.log(JSON.stringify({ out, ms: Date.now() - t0, fps, ...info }));
if (errors.length) console.log(errors.slice(0, 30).join('\n'));
await browser.close();
