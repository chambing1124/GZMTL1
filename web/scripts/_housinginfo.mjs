import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=TYXL&exit=B', { waitUntil:'load' });
await page.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await page.waitForTimeout(1200);
console.log(JSON.stringify(await page.evaluate(async () => {
  const three = await import('/node_modules/three/build/three.module.js');
  const sc=window.gzl1.current.scene;
  const rc=new three.Raycaster(new three.Vector3(-108,30,2800), new three.Vector3(0,-1,0));
  const objs=[]; sc.traverse(o=>{ if(o.isMesh) objs.push(o); });
  const h=rc.intersectObjects(objs,false)[0];
  if(!h) return null;
  const o=h.object; const b=new three.Box3().setFromObject(o);
  return {name:o.name, vis:o.visible, parent:o.parent?.name, pos:[o.position.x,o.position.y,o.position.z], bbox:{min:[b.min.x,b.min.y,b.min.z],max:[b.max.x,b.max.y,b.max.z]}, geoBBox: o.geometry?.boundingBox ? {min:o.geometry.boundingBox.min.toArray(),max:o.geometry.boundingBox.max.toArray()} : null};
})));
await browser.close();
