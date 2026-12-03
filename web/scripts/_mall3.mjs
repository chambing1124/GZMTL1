import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on('pageerror', e => console.log('ERR', e.message));
await page.goto('http://localhost:5173/?lang=zh&scene=shop&station=TYXL&shop=TYXL-S3', { waitUntil: 'load' });
await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
await page.waitForTimeout(1200);
for (const [n, x, z, yaw] of [['north',0,-6,0],['west',-4,-8,Math.PI/2],['east',4,-8,-Math.PI/2],['back',0,-14,0]]) {
  await page.evaluate(([x,z,yaw]) => window.gzl1.player.teleport(x, z, yaw, -0.02), [x,z,yaw]);
  await page.waitForTimeout(900);
  await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/mall3_'+n+'.png' });
}
console.log('done');
await browser.close();
