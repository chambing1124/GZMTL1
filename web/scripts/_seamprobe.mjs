import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=DSK&exit=F', { waitUntil:'load' });
await page.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await page.waitForTimeout(1200);
console.log(JSON.stringify(await page.evaluate(async () => {
  const three = await import('/node_modules/three/build/three.module.js');
  const cam = window.gzl1.engine.camera;
  const rc = new three.Raycaster();
  const pts = [[0.7,-0.7],[0.5,-0.5],[0.85,-0.8],[0.2,-0.5]];
  const all=[]; window.gzl1.current.scene.traverse(o=>{ if(o.isMesh) all.push(o); });
  return pts.map(([x,y])=>{ rc.setFromCamera(new three.Vector2(x,y), cam); const h=rc.intersectObjects(all,false)[0]; return h?{p:[x,y],name:h.object.name,type:h.object.type,mat:h.object.material?.type,color:h.object.material?.color?.getHexString?.(),y:+h.point.y.toFixed(2)}:{p:[x,y],none:true}; });
})));
await browser.close();
