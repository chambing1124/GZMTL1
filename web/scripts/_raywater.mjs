import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=TYXL&exit=B', { waitUntil:'load' });
await page.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await page.waitForTimeout(800);
console.log(JSON.stringify(await page.evaluate(async () => {
  const keys=Object.keys(window.gzl1||{});
  let three=null;
  try { three = await import('/node_modules/three/build/three.module.js'); } catch(e) { return {keys, err:String(e)}; }
  const sc=window.gzl1.current.scene;
  const rc=new three.Raycaster(new three.Vector3(-108,30,2800), new three.Vector3(0,-1,0));
  const objs=[]; sc.traverse(o=>{ if(o.isMesh) objs.push(o); }); const hits=rc.intersectObjects(objs,false).slice(0,10).map(h=>({name:h.object.name,type:h.object.type,dist:+h.distance.toFixed(2),y:+h.point.y.toFixed(2),mat:h.object.material?.type,color:h.object.material?.color?.getHexString?.()}));
  return {keys, hits};
})));
await browser.close();