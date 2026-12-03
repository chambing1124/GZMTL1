import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await page.addInitScript(() => { const s = JSON.parse(localStorage.getItem('gzl1.settings')||'{}'); localStorage.setItem('gzl1.settings', JSON.stringify({...s, quality:'high', headBob:false})); });
page.on('pageerror', e => console.log('ERR', e.message));
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=TYXL&exit=B', { waitUntil: 'load' });
await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
await page.waitForTimeout(2500);
await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/tyxl_b.png' });
const info = await page.evaluate(() => {
  const p = window.gzl1.player.position;
  const t = window.gzl1.current.tile;
  const near = (t.buildings||[]).map(b => { const cx=b.poly.reduce((a,q)=>a+q[0],0)/b.poly.length, cy=b.poly.reduce((a,q)=>a+q[1],0)/b.poly.length; return { d:+Math.hypot(cx-p.x, cy+p.z).toFixed(1), h:b.height, id:b.id }; }).sort((a,b)=>a.d-b.d).slice(0,5);
  return { p:{x:+p.x.toFixed(1), z:+p.z.toFixed(1), yaw:+window.gzl1.player.yaw.toFixed(2)}, spawn: window.gzl1.current.params.spawn, near };
});
console.log(JSON.stringify(info));
await browser.close();
