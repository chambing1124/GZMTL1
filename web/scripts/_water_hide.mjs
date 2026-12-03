import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.addInitScript(() => { const s=JSON.parse(localStorage.getItem('gzl1.settings')||'{}'); localStorage.setItem('gzl1.settings', JSON.stringify({...s, quality:'medium', headBob:false})); });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=TYXL&exit=B', { waitUntil:'load' });
await page.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await page.waitForTimeout(2000);
await page.evaluate(() => window.gzl1.player.teleport(-108, 2800, Math.PI, -0.5));
await page.waitForTimeout(700);
console.log(JSON.stringify(await page.evaluate(() => {
  const sc=window.gzl1.current.scene;
  const names=['Regional land','Regional streets','Regional waterways','Regional quays','Regional bridge decks','Regional courtyards and river parks'];
  const out={}; for(const n of names){ const o=sc.getObjectByName(n); out[n]=o?{vis:o.visible,y:o.position.y,mat:o.material?.type}:null; }
  return out;
})));
await page.evaluate(() => {
  const sc=window.gzl1.current.scene;
  for(const n of ['Regional land','Regional streets','Regional quays','Regional bridge decks','Regional courtyards and river parks']) { const o=sc.getObjectByName(n); if(o) o.visible=false; }
  const w=sc.getObjectByName('Regional waterways'); if(w){ w.visible=true; w.frustumCulled=false; }
});
await page.waitForTimeout(700);
await page.screenshot({ path:'C:/Users/18312/GZL1_Project/.tmp/w6_nowaterland.png' });
await browser.close();
