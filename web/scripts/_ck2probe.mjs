import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=XMK&exit=C', { waitUntil:'load' });
await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 120000 });
await page.waitForTimeout(900);
await page.evaluate(() => window.gzl1.player.teleport(35.5, 47, 0, 0));
await page.waitForTimeout(900);
console.log(JSON.stringify(await page.evaluate(() => {
  const c=window.gzl1.current, p=window.gzl1.player.position;
  return { p:{x:+p.x.toFixed(1),z:+p.z.toFixed(1)}, ck:c.station.checkinSpots.map(s=>[s.id,s.x,s.y,s.radius]), focus: window.gzl1.interactor.focused ? {id:window.gzl1.interactor.focused.id, x:window.gzl1.interactor.focused.position.x, z:window.gzl1.interactor.focused.position.z, r:window.gzl1.interactor.focused.radius} : null, items: window.gzl1.interactor.all().map(i=>[i.id,i.position.x.toFixed(1),i.position.z.toFixed(1),i.radius]) };
})));
await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/ck2.png' });
await browser.close();
