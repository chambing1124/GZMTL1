// Screenshots of the wayfinding guide (item 5) with the HUD on: node scripts/_guide.mjs <outDir>
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const out = resolve(process.argv[2] || '../.tmp/guide');
mkdirSync(out, { recursive: true });
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = process.env.GZL1_URL || 'http://localhost:5173';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const errors = [];
const VIEWS = [
  // [file, query, teleport [x, z, yaw, pitch] or null, wait ms]
  ['01_站厅_扶梯口出站指引', 'scene=concourse&station=DSK&arrival=escalator', [9.0, 1.45, -Math.PI / 2, -0.22], 1800],
  ['02_站厅_闸机前刷卡提示', 'scene=concourse&station=DSK&arrival=escalator', [22.3, -2.15, -Math.PI / 2, -0.12], 1800],
  ['03_站厅_进站引向下行扶梯', 'scene=concourse&station=DSK&arrival=exit&exit=F', null, 2200],
  ['04_站台_下车后引向扶梯', 'scene=platform&station=CJC&arrival=train', [-12, 4.2, -Math.PI * 0.62, -0.25], 2200],
  ['05_站台_候车引向车门', 'scene=platform&station=DSK&arrival=escalator', [-14, 1.0, -Math.PI * 0.2, -0.2], 2200],
  ['06_街区_引向打卡点', 'scene=city&station=DSK&exit=F', null, 3500],
  ['07_列车_直达提示', 'scene=ride&from=XL&to=CJC', null, 2500],
];
for (const [name, q, tp, wait] of VIEWS) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', (e) => errors.push(`[${name}] ${e.message}`));
  await page.addInitScript(() => {
    const s = JSON.parse(localStorage.getItem('gzl1.settings') || '{}');
    localStorage.setItem('gzl1.settings', JSON.stringify({ ...s, quality: 'high', headBob: false }));
  });
  await page.goto(`${BASE}/?lang=zh&${q}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
  if (tp) await page.evaluate((t) => window.gzl1.player.teleport(t[0], t[1], t[2], t[3]), tp);
  else if (name.startsWith('06')) await page.evaluate(() => (window.gzl1.player.pitch = -0.2));
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${out}/${name}.png` });
  await page.close();
}
console.log(errors.length ? errors.join('\n') : 'no page errors');
await browser.close();
