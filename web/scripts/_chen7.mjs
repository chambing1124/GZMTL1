import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on('pageerror', e => console.log('ERR', e.message));
await page.addInitScript(() => { const s = JSON.parse(localStorage.getItem('gzl1.settings')||'{}'); localStorage.setItem('gzl1.settings', JSON.stringify({...s, quality:'high', headBob:false})); });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=CJC&exit=E', { waitUntil: 'load' });
await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
await page.waitForTimeout(1200);
// gate hall / visitor desk, facing the guide (north)
await page.evaluate(() => window.gzl1.player.teleport(-123.35, -91.2, 0, -0.02));
await page.waitForTimeout(1400);
await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/chen_gate.png' });
const talk = await page.evaluate(() => {
  const f = window.gzl1.interactor.focused;
  if (f) window.gzl1.interactor.activate();
  return f ? { id: f.id, label: f.label() } : null;
});
console.log('talk', JSON.stringify(talk));
await page.waitForTimeout(500);
await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/chen_dialog.png' });
const panel = await page.evaluate(() => ({ modal: !!document.querySelector('.modal'), text: document.querySelector('.dialog-text')?.textContent }));
console.log('dialog', JSON.stringify(panel));
// close dialog, go to main hall
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
await page.evaluate(() => window.gzl1.player.teleport(-128.1, -110.5, 0, -0.04));
await page.waitForTimeout(1500);
await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/chen_hall.png' });
const route = await page.evaluate(() => {
  const sc = window.gzl1.current, g = sc.guide, p = window.gzl1.player.position;
  return { p: {x:+p.x.toFixed(1), y:+p.y.toFixed(2), z:+p.z.toFixed(1)}, path: g.path?.map(q=>q.map(v=>+v.toFixed(1))), corners: g.path?.length, placed: g.placed.length, text: document.querySelector('.guide-text')?.textContent, dist: document.querySelector('.guide-dist')?.textContent };
});
console.log('route', JSON.stringify(route));
await browser.close();
