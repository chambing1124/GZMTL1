import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
for (const [st, shop] of [['XL','XL-S2'],['TYXL','TYXL-S2'],['XMK','XMK-S1']]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => console.log('ERR', st, e.message));
  await page.goto('http://localhost:5173/?lang=zh&scene=shop&station='+st+'&shop='+shop, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
  await page.waitForTimeout(900);
  const r = await page.evaluate(() => ({ id: window.gzl1.current.id, shop: window.gzl1.current.shop?.id, kind: window.gzl1.current.shop?.kind, npcs: window.gzl1.current.npcs?.map(n=>n.def.id), guide: document.querySelector('.guide-text')?.textContent }));
  console.log(st, JSON.stringify(r));
  await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/shop_'+shop+'.png' });
  await page.close();
}
await browser.close();
