import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on('pageerror', e => console.log('ERR', e.message));
await page.addInitScript(() => { const s = JSON.parse(localStorage.getItem('gzl1.settings')||'{}'); localStorage.setItem('gzl1.settings', JSON.stringify({...s, quality:'high', headBob:false})); });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=CJC&exit=E', { waitUntil: 'load' });
await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
await page.waitForTimeout(1500);
const route = await page.evaluate(() => {
  const sc = window.gzl1.current, g = sc.guide, p = window.gzl1.player.position;
  let len = 0; if (g.path) for (let i=1;i<g.path.length;i++) len += Math.hypot(g.path[i][0]-g.path[i-1][0], g.path[i][1]-g.path[i-1][1]);
  return { p:{x:+p.x.toFixed(1),z:+p.z.toFixed(1)}, goal:g.goal?.id, path:g.path?.map(q=>q.map(v=>+v.toFixed(1))), len:+len.toFixed(0), placed:g.placed.length, text:document.querySelector('.guide-text')?.textContent, dist:document.querySelector('.guide-dist')?.textContent };
});
console.log('route', JSON.stringify(route));
// guide at the desk, from the visitor side
await page.evaluate(() => window.gzl1.player.teleport(-123.1, -92.8, 0, -0.02));
await page.waitForTimeout(1200);
const talk = await page.evaluate(() => { const f = window.gzl1.interactor.focused; if (f) window.gzl1.interactor.activate(); return f ? {id:f.id,label:f.label()} : null; });
console.log('talk', JSON.stringify(talk));
await page.waitForTimeout(500);
await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/chen_dialog2.png' });
// close and stand in front of the main hall platform, marker inside
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
const lmShot = await page.evaluate(() => {
  const sc = window.gzl1.current;
  const lm = sc.scene.getObjectByName('landmarks').children[0];
  const v = lm.localToWorld(new lm.position.constructor(0, 0, 6.5));
  window.gzl1.player.teleport(v.x, v.z, lm.rotation.y, 0.02);
  return { x:+v.x.toFixed(1), z:+v.z.toFixed(1) };
});
await page.waitForTimeout(1500);
await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/chen_checkin2.png' });
console.log('shot', JSON.stringify(lmShot));
await browser.close();
