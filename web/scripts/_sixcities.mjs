import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const list = [['XL','E'],['CJC','E'],['XMK','C'],['LSLY','C'],['DSK','F'],['TYXL','B']];
const hide = '.hud,.crosshair,.prompt,.paused,.toasts,.minimap,.guide-layer{display:none!important}';
for (const [st, ex] of list) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errs=[]; page.on('pageerror', e=>errs.push(e.message)); page.on('console', m=>{if(m.type()==='error' && !/Failed to load resource/.test(m.text())) errs.push(m.text().slice(0,160));});
  await page.addInitScript(() => { const s=JSON.parse(localStorage.getItem('gzl1.settings')||'{}'); localStorage.setItem('gzl1.settings', JSON.stringify({...s, quality:'high', headBob:false})); });
  await page.goto('http://localhost:5173/?lang=zh&scene=city&station='+st+'&exit='+ex, { waitUntil:'load' });
  await page.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
  await page.waitForTimeout(1800);
  await page.addStyleTag({ content: hide });
  await page.evaluate(() => { if(window.gzl1.body?.char) window.gzl1.body.char.visible=false; window.gzl1.current.scene.traverse((o)=>{ if(o.name==='GuideArrows'||o.type==='Sprite') o.visible=false; }); });
  await page.waitForTimeout(700);
  await page.screenshot({ path:'C:/Users/18312/GZL1_Project/.tmp/six/'+st+'.png' });
  console.log(st, 'errors', errs.slice(0,2));
  await page.close();
}
await browser.close();
