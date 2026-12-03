import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = process.env.GZL1_URL || 'http://localhost:5175';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(`${BASE}/?lang=zh&scene=concourse&station=DSK&arrival=escalator`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 60000 });
await page.evaluate(() => window.gzl1.player.teleport(22.3, -2.15, -Math.PI / 2, -0.12));
await page.waitForTimeout(1200);
const r = await page.evaluate(() => {
  const g = window.gzl1.current.guide;
  return { path: g.path?.map((p) => p.map((v) => +v.toFixed(2))), placed: g.placed.map((p) => [+p.x.toFixed(2), +p.z.toFixed(2)]), slots: window.gzl1.current.slots.map((s) => [s.exit.ref, s.x, s.z, s.exit.status, !!s.exit.scene]) };
});
console.log(JSON.stringify(r));
await browser.close();
