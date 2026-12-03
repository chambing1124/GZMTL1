import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
for (const [st, ex] of [['DSK','F'],['TYXL','B']]) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type()==='error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await page.addInitScript(() => { const s = JSON.parse(localStorage.getItem('gzl1.settings')||'{}'); localStorage.setItem('gzl1.settings', JSON.stringify({...s, quality:'high', headBob:false})); });
  const t0 = Date.now();
  await page.goto('http://localhost:5173/?lang=zh&scene=city&station='+st+'&exit='+ex, { waitUntil:'load' });
  await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  const stats = await page.evaluate(() => {
    let mesh=0, std=0, map=0, normal=0, rough=0, phys=0;
    const seen = new Set();
    window.gzl1.current.scene.traverse(o => { const m=o.material; if(!m) return; const arr=Array.isArray(m)?m:[m]; for(const x of arr){ if(seen.has(x)) continue; seen.add(x); if(x.isMeshStandardMaterial) std++; if(x.map) map++; if(x.normalMap) normal++; if(x.roughnessMap) rough++; if(x.isMeshPhysicalMaterial) phys++; } mesh++; });
    return { mesh, std, map, normal, rough, phys, tris: window.gzl1.current.scene.children.length };
  });
  console.log(st, 'load', Date.now()-t0, 'ms', JSON.stringify(stats), 'errors', errs.slice(0,3));
  await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/pbr_'+st+'.png' });
  await page.close();
}
await browser.close();
