import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 675 } });
const logs=[]; page.on('console', m=>{if(m.type()==='error') logs.push(m.text().slice(0,600));}); page.on('pageerror', e=>logs.push('PAGEERR '+e.message.slice(0,300)));
await page.addInitScript(() => { const s=JSON.parse(localStorage.getItem('gzl1.settings')||'{}'); localStorage.setItem('gzl1.settings', JSON.stringify({...s, quality:'low', headBob:false})); });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=DSK&exit=F', { waitUntil:'load' });
await page.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await page.waitForTimeout(2500);
for(const L of logs){ const i=L.indexOf('ERROR'); const j=L.indexOf('Program Info Log'); if(i>=0||j>=0) console.log(L.slice(Math.min(i>=0?i:j, j>=0?j:i), Math.min(L.length, (j>=0?j:i)+800))); }
console.log(JSON.stringify(await page.evaluate(() => ({ renderer: window.gzl1.engine.renderer.info, cam: window.gzl1.engine.camera.position.toArray(), child: window.gzl1.current.scene.children.length, bg: window.gzl1.current.scene.background?.getHexString?.() }))));
await browser.close();