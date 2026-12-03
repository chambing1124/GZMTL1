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
  const named=[]; sc.traverse(o=>{ if(o.name==='Regional waterways') named.push({isWater:!!o.isWater, vis:o.visible, y:o.position.y, z:o.position.z, mat:o.material?.type}); });
  const cam=window.gzl1.engine? null : null;
  return { named, p:{x:window.gzl1.player.position.x,z:window.gzl1.player.position.z,y:window.gzl1.player.position.y}, dir:(()=>{const d=new (window.gzl1.current.scene.position.constructor)(); return null;})() };
})));
// add a red box at the river centre
await page.evaluate(() => {
  const sc=window.gzl1.current.scene;
  const box=new (sc.children[0].constructor)(); // not reliable
});
await page.screenshot({ path:'C:/Users/18312/GZL1_Project/.tmp/w5.png' });
await browser.close();
