import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=DSK&exit=F', { waitUntil:'load' });
await page.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await page.waitForTimeout(1000);
console.log(JSON.stringify(await page.evaluate(() => {
  const c=window.gzl1.current;
  const arr=[]; c.scene.traverse(o=>{ if(o.isMesh && o.material===undefined) return; if(o.isMesh){ const m=o.material; if(m && (m.clearcoat>0||m.transparent)) arr.push({name:o.name, clear:m.clearcoat, op:m.opacity, y:+o.position.y.toFixed(2), x:+o.position.x.toFixed(1), z:+o.position.z.toFixed(1)}); }});
  return {params: c.params, player:[+window.gzl1.player.position.x.toFixed(1),+window.gzl1.player.position.z.toFixed(1)], arr:arr.slice(0,20)};
})));
await browser.close();
