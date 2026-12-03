import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=TYXL&exit=B', { waitUntil:'load' });
await page.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await page.waitForTimeout(1000);
console.log(JSON.stringify(await page.evaluate(() => {
  const w=window.gzl1.current.scene.getObjectByName('Regional waterways');
  const g=w.geometry;
  let anc=[], p=w; while(p){ anc.push({name:p.name, type:p.type, vis:p.visible, layers:p.layers?.mask}); p=p.parent; }
  return { idx:g.index?g.index.count:null, pos:g.attributes.position.count, drawRange:g.drawRange, groups:g.groups?.length, uv:!!g.attributes.uv, normal:!!g.attributes.normal, matVis:w.material.visible, layers:w.layers.mask, renderOrder:w.renderOrder, anc, det:+w.matrixWorld.determinant().toFixed(2) };
})));
await browser.close();
