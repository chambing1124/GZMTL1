import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
for (const shop of ['TYXL-S3','TYXL-S4']) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', e => console.log('ERR', shop, e.message));
  await page.goto('http://localhost:5173/?lang=zh&scene=shop&station=TYXL&shop='+shop, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
  await page.waitForTimeout(1200);
  const info = await page.evaluate(() => ({ mall: window.gzl1.current.mall, roomW: window.gzl1.current.roomW, npcs: window.gzl1.current.npcs.map(n=>({id:n.def.id,x:+n.position.x.toFixed(1),z:+n.position.z.toFixed(1)})), guide: document.querySelector('.guide-text')?.textContent }));
  console.log(shop, JSON.stringify(info));
  await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/mall_'+shop+'.png' });
  // walk to the directory and open the gift panel
  await page.evaluate(() => window.gzl1.player.teleport(0, -6.4, 0, 0));
  await page.waitForTimeout(800);
  const f = await page.evaluate(() => { const x = window.gzl1.interactor.focused; return x ? {id:x.id,label:x.label()} : null; });
  console.log('focus', JSON.stringify(f));
  await page.evaluate(() => window.gzl1.interactor.activate());
  await page.waitForTimeout(500);
  const panel = await page.evaluate(() => ({ modal: !!document.querySelector('.modal'), products: [...document.querySelectorAll('.product-name')].map(x=>x.textContent) }));
  console.log('panel', JSON.stringify(panel));
  await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/mall_panel_'+shop+'.png' });
  await page.close();
}
await browser.close();
