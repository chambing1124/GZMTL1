import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=DSK&exit=F', { waitUntil:'load' });
await page.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await page.waitForTimeout(1000);
console.log(JSON.stringify(await page.evaluate(() => {
  const out=[]; window.gzl1.current.scene.traverse(o=>{ if(o.name && /AC|hoard|grime|Puddle|Distant|shaft/i.test(o.name)) out.push({name:o.name,type:o.type,count:o.count,vis:o.visible}); });
  return out;
})));
await browser.close();
