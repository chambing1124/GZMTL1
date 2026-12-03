import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.addInitScript(() => { const s=JSON.parse(localStorage.getItem('gzl1.settings')||'{}'); localStorage.setItem('gzl1.settings', JSON.stringify({...s, quality:'medium', headBob:false})); });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=TYXL&exit=B', { waitUntil:'load' });
await page.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await page.waitForTimeout(2000);
await page.evaluate(() => window.gzl1.player.teleport(-108, 2800, Math.PI, -0.5));
await page.waitForTimeout(500);
console.log(JSON.stringify(await page.evaluate(() => {
  const sc=window.gzl1.current.scene; const w=sc.getObjectByName('Regional waterways');
  let hidden=0, kept=0;
  sc.traverse(o=>{ if(o.isMesh){ if(o===w){kept++;} else {o.visible=false;hidden++;} } });
  return {hidden, kept, bg:sc.background?.getHexString?.(), fog:!!sc.fog, wvis:w.visible};
})));
await page.waitForTimeout(600);
await page.screenshot({ path:'C:/Users/18312/GZL1_Project/.tmp/w8_onlywater.png' });
await browser.close();
