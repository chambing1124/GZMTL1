import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=TYXL&exit=B', { waitUntil: 'load' });
await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
await page.waitForTimeout(800);
await page.evaluate(() => window.gzl1.player.teleport(135.5, 34.9, 0, 0));
await page.waitForTimeout(1000);
console.log(JSON.stringify(await page.evaluate(() => {
  const sc = window.gzl1.current, p = window.gzl1.player.position;
  const it = window.gzl1.interactor.focused;
  return { p:{x:+p.x.toFixed(1),z:+p.z.toFixed(1)}, ck:sc.station.checkinSpots.map(c=>[c.id,c.x,c.y,c.radius]), focus: it ? {id:it.id, label:it.label(), x:it.position.x, z:it.position.z, r:it.radius} : null, at: sc.guide.goals.map(g=>g.id) };
})));
await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/ck3.png' });
await browser.close();
