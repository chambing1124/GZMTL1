import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await page.addInitScript(() => { const s = JSON.parse(localStorage.getItem('gzl1.settings') || '{}'); localStorage.setItem('gzl1.settings', JSON.stringify({ ...s, quality: 'high', headBob: false })); });
for (const [id, name] of [['TYXL-S3','08_parc_central'],['TYXL-S4','09_teemall']]) {
  await page.goto('http://localhost:5173/?lang=zh&scene=shop&station=TYXL&shop=' + id, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
  await page.waitForTimeout(900);
  await page.evaluate(() => window.gzl1.player.teleport(2, -5, 0.62, -0.03));
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/final_shots/' + name + '_wide.png' });
  console.log('shot', name);
}
await browser.close();