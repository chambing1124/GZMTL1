import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=CJC&exit=E', { waitUntil: 'load' });
await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
await page.waitForTimeout(800);
const r = await page.evaluate(() => {
  const sc = window.gzl1.current;
  const out = [];
  for (const z of [-108, -110, -111, -112, -114, -116, -118, -120, -122, -124, -126]) out.push([z, sc.floorAt(-128.1, z, 4), sc.floorAt(-128.1, z, 0)]);
  return out;
});
console.log(JSON.stringify(r));
await browser.close();
