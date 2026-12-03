import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = process.env.GZL1_URL || 'http://localhost:5175';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
for (const st of ['DSK', 'TYXL', 'CJC', 'XL', 'LSLY', 'XMK']) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(`${BASE}/?lang=zh&scene=city&station=${st}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
  await page.waitForTimeout(800);
  const r = await page.evaluate(() => {
    const sc = window.gzl1.current, g = sc.grid;
    const t0 = performance.now();
    const G = g.constructor;
    const g2 = new G(g.col, g.x0, g.z0, g.x0 + g.nx * g.cell, g.z0 + g.nz * g.cell, g.cell);
    const t1 = performance.now();
    const c = sc.station.checkinSpots[0];
    const f = g2.field(c.x, -c.y);
    const t2 = performance.now();
    const p = window.gzl1.player.position;
    const path = f && g2.route(f, p.x, p.z, { x: c.x, z: -c.y }, 0.35);
    const t3 = performance.now();
    let len = 0;
    if (path) for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    return { cells: g.nx * g.nz, build: +(t1 - t0).toFixed(1), field: +(t2 - t1).toFixed(1), route: +(t3 - t2).toFixed(1), corners: path?.length, len: +len.toFixed(0), straight: +Math.hypot(c.x - p.x, -c.y - p.z).toFixed(0), guide: document.querySelector('.guide-layer .guide-text')?.textContent };
  });
  console.log(st, JSON.stringify(r));
  await page.close();
}
await browser.close();
