import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
const OUT = 'C:/Users/18312/GZL1_Project/.tmp/final_shots';
mkdirSync(OUT, { recursive: true });
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = 'http://localhost:5173';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on('pageerror', e => console.log('ERR', e.message));
await page.addInitScript(() => { const s = JSON.parse(localStorage.getItem('gzl1.settings') || '{}'); localStorage.setItem('gzl1.settings', JSON.stringify({ ...s, quality: 'high', headBob: false })); localStorage.setItem('gzl1.wallet.v1', JSON.stringify({ coins: 300, started: true })); });
const go = async (q) => {
  await page.goto(BASE + '/?lang=zh&' + q, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
  await page.waitForTimeout(1200);
};
const shot = async (name) => { await page.screenshot({ path: OUT + '/' + name + '.png' }); console.log('shot', name); };

// 1 Chen Hall guide
await go('scene=city&station=CJC&exit=E');
await page.evaluate(() => window.gzl1.player.teleport(-123.1, -92.4, 0, 0.02));
await page.waitForTimeout(900);
await shot('01_chen_guide');

// 2 Chen Hall check-in inside the hall
await page.evaluate(() => window.gzl1.player.teleport(-128.7, -109.5, 0, -0.12));
await page.waitForTimeout(1000);
await shot('02_chen_checkin');

// 3 Chen Hall cultural gifts
await page.evaluate(() => window.gzl1.player.teleport(-123.1, -93.2, 0, 0));
await page.waitForTimeout(800);
await page.evaluate(() => window.gzl1.interactor.activate());
await page.waitForTimeout(400);
await page.evaluate(() => { const b = [...document.querySelectorAll('.dialog-opt')].find((x) => /文创/.test(x.textContent || '')); b?.click(); });
await page.waitForTimeout(500);
await shot('03_chen_gifts');

// 4 street guide
await go('scene=city&station=DSK&exit=F');
await page.evaluate(() => (window.gzl1.player.pitch = -0.2));
await page.waitForTimeout(800);
await shot('04_street_guide');

// 5 meal menu, 6 served
await go('scene=shop&station=DSK&shop=DSK-S2');
await page.evaluate(() => window.gzl1.current.openMealMenu());
await page.waitForTimeout(400);
await page.evaluate(() => { const it = [...document.querySelectorAll('.menu-item')].find((x) => /白切鸡/.test(x.textContent || '')); it?.querySelectorAll('.qty button')[1]?.click(); });
await page.waitForTimeout(400);
await shot('05_meal_menu');
await page.evaluate(() => { const b = [...document.querySelectorAll('.modal button')].find((x) => /下单/.test(x.textContent || '')); b?.click(); });
await page.waitForTimeout(900);
await shot('06_meal_receipt');
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
await page.evaluate(() => window.gzl1.player.teleport(-1.25, -3.3, Math.PI, 0));
await page.waitForTimeout(700);
await page.evaluate(() => window.gzl1.interactor.activate());
await page.waitForTimeout(2300);
await shot('07_meal_served');

// 8 Parc Central mall, 9 Teemall
for (const [id, name] of [['TYXL-S3', '08_parc_central'], ['TYXL-S4', '09_teemall']]) {
  await page.goto(BASE + '/?lang=zh&scene=shop&station=TYXL&shop=' + id, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
  await page.waitForTimeout(1000);
  await page.evaluate(() => window.gzl1.player.teleport(0, -10, 0, -0.02));
  await page.waitForTimeout(1000);
  await shot(name);
}

// 10 TYXL B exit + mall portal
await go('scene=city&station=TYXL&exit=B');
await shot('10_tyxl_b_exit');
await page.evaluate(() => window.gzl1.player.teleport(112.0, 39.8, -Math.PI / 2, -0.02));
await page.waitForTimeout(1200);
await shot('11_mall_portal');
await browser.close();
console.log('done');
