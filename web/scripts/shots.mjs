// Art-review screenshots of fixed views in headless Edge (dev server + backend must be running):
//   node scripts/shots.mjs <outDir> [tag]
// Each view is a debug deep link (see App.debugRoute) with the HUD hidden, so before/after grades compare 1:1.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const out = resolve(process.argv[2] || '../.tmp/shots');
const tag = process.argv[3] || 'shot';
mkdirSync(out, { recursive: true });
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = process.env.GZL1_URL || 'http://localhost:5173';
const QUALITY = process.env.GZL1_QUALITY || 'high';
const VIEWS = [
  ['city_DSK_F', 'scene=city&station=DSK&exit=F'],
  ['city_DSK_far', 'scene=city&station=DSK&exit=F&cam=-25,-46,150,4'],
  ['city_TYXL_B', 'scene=city&station=TYXL&exit=B'],
  ['city_CJC', 'scene=city&station=CJC'],
  ['platform_XL', 'scene=platform&station=XL&arrival=escalator'],
  ['platform_DSK', 'scene=platform&station=DSK&arrival=escalator'],
  ['ride_ground', 'scene=ride&from=XL&to=CJC'],
  // dusk review: glass towers from below, front-lit blocks, lake and river reflections
  ['city_TYXL_towers', 'scene=city&station=TYXL&exit=B&cam=0,60,50,14'],
  ['city_DSK_front', 'scene=city&station=DSK&exit=F&cam=-25,-46,60,6'],
  ['city_LSLY_lake', 'scene=city&station=LSLY&cam=245,100,265,-6'],
  ['city_XL_river', 'scene=city&station=XL&cam=-322,200,250,-6'],
];
const only = process.env.GZL1_VIEWS ? new Set(process.env.GZL1_VIEWS.split(',')) : null;
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const errors = [];
for (const [name, q] of VIEWS) {
  if (only && !only.has(name)) continue;
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', (e) => errors.push(`[${name}] ${e.message}`));
  await page.addInitScript((quality) => {
    const s = JSON.parse(localStorage.getItem('gzl1.settings') || '{}');
    localStorage.setItem('gzl1.settings', JSON.stringify({ ...s, quality, headBob: false }));
  }, QUALITY);
  await page.goto(`${BASE}/?lang=zh&hud=0&${q}`, { waitUntil: 'load' });
  try {
    await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
  } catch {
    errors.push(`[${name}] not ready`);
  }
  // ride: wait until the train is out on the open-air stretch
  await page.waitForTimeout(name.startsWith('ride') ? 9000 : 2500);
  const f = `${out}/${name}_${tag}.png`;
  await page.screenshot({ path: f });
  console.log('shot', f);
  await page.close();
}
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no page errors');
await browser.close();
