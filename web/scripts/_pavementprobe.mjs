import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=DSK&exit=F', { waitUntil:'load' });
await page.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await page.waitForTimeout(800);
console.log(JSON.stringify(await page.evaluate(() => {
  const out=[]; window.gzl1.current.scene.traverse(o=>{ if(o.isMesh && /Pave|paving|sidewalk/i.test(o.name)) out.push({name:o.name, y:+o.position.y.toFixed(2), map:!!o.material?.map, mapImg:o.material?.map?.image?.width||0, color:o.material?.color?.getHexString?.(), rough:o.material?.roughness, hasUV:!!o.geometry?.attributes?.uv}); });
  return out.slice(0,30);
})));
await browser.close();
