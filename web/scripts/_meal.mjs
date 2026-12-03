import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on('pageerror', e => console.log('ERR', e.message));
await page.addInitScript(() => { const s = JSON.parse(localStorage.getItem('gzl1.settings')||'{}'); localStorage.setItem('gzl1.settings', JSON.stringify({...s, quality:'high', headBob:false})); });
await page.goto('http://localhost:5173/?lang=zh&scene=shop&station=DSK&shop=DSK-S2', { waitUntil: 'load' });
await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
await page.waitForTimeout(1200);
console.log('before', await page.evaluate(() => ({ coins: JSON.parse(localStorage.getItem('gzl1.wallet.v1')||'{}').coins, meal: window.gzl1.current.meal, tables: window.gzl1.current.tables })));
await page.evaluate(() => window.gzl1.current.openMealMenu());
await page.waitForTimeout(400);
await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/meal_menu.png' });
// one white-cut chicken, one roast goose
await page.evaluate(() => {
  const items = [...document.querySelectorAll('.menu-item')];
  for (const it of items) {
    if (/白切鸡|烧鹅/.test(it.textContent||'')) it.querySelectorAll('.qty button')[1]?.click();
  }
});
await page.waitForTimeout(400);
await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/meal_cart.png' });
const sum = await page.evaluate(() => document.querySelector('.order-total')?.textContent);
console.log('sum', sum);
await page.evaluate(() => { const b = [...document.querySelectorAll('.modal button')].find(x => /下单/.test(x.textContent||'')); b?.click(); });
await page.waitForTimeout(1200);
const receipt = await page.evaluate(() => ({ text: document.querySelector('.receipt')?.textContent?.slice(0,200), pay: document.querySelector('.receipt-pay')?.textContent, coins: JSON.parse(localStorage.getItem('gzl1.wallet.v1')||'{}').coins, meal: window.gzl1.current.meal }));
console.log('receipt', JSON.stringify(receipt));
await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/meal_receipt.png' });
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
// go to the seat by the first table, facing it (south -> north)
await page.evaluate(() => window.gzl1.player.teleport(-1.25, -3.3, Math.PI, -0.08));
await page.waitForTimeout(900);
const seatF = await page.evaluate(() => { const f = window.gzl1.interactor.focused; return f ? { id: f.id, label: f.label() } : null; });
console.log('seat focus', JSON.stringify(seatF));
await page.evaluate(() => window.gzl1.interactor.activate());
await page.waitForTimeout(2200);
console.log('seated', await page.evaluate(() => ({ meal: window.gzl1.current.meal, seated: window.gzl1.player.seated, eye: window.gzl1.player.opts.eyeHeight, tray: !!window.gzl1.current.tray, dish: !!window.gzl1.current.dish })));
await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/meal_served.png' });
const eatF = await page.evaluate(() => { const f = window.gzl1.interactor.focused; return f ? { id: f.id, label: f.label() } : null; });
console.log('eat focus', JSON.stringify(eatF));
await page.evaluate(() => window.gzl1.interactor.activate());
await page.waitForTimeout(500);
await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/meal_eating.png' });
console.log('eating', await page.evaluate(() => window.gzl1.current.meal));
await page.waitForTimeout(1600);
const standF = await page.evaluate(() => { const f = window.gzl1.interactor.focused; return f ? { id: f.id, label: f.label() } : null; });
console.log('stand focus', JSON.stringify(standF));
await page.evaluate(() => window.gzl1.interactor.activate());
await page.waitForTimeout(500);
console.log('stood', await page.evaluate(() => ({ meal: window.gzl1.current.meal, seated: window.gzl1.player.seated, eye: window.gzl1.player.opts.eyeHeight })));
await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/meal_stood.png' });
await browser.close();
