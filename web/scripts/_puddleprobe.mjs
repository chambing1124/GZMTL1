import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1000, height: 600 } });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=DSK&exit=F', { waitUntil:'load' });
await page.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await page.waitForTimeout(1200);
console.log(JSON.stringify(await page.evaluate(() => {
  const p=window.gzl1.player.position;
  const out=[];
  window.gzl1.current.scene.traverse(o=>{ const m=o.material; if(o.isMesh && m && (m.transparent || m.clearcoat>0) && !m.map?.name?.includes('shadow')) out.push({name:o.name, pos:[+o.position.x.toFixed(1),+o.position.y.toFixed(2),+o.position.z.toFixed(1)], scale:[o.scale.x,o.scale.y,o.scale.z], mat:m.type, op:m.opacity, clear:m.clearcoat||0, vis:o.visible}); });
  return {player:[+p.x.toFixed(1),+p.z.toFixed(1)], puddles:out.filter(x=>x.clear>0||x.op<0.8).slice(0,20)};
})));
await browser.close();
