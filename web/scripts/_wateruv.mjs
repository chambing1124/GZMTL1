import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=TYXL&exit=B', { waitUntil:'load' });
await page.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await page.waitForTimeout(1000);
console.log(JSON.stringify(await page.evaluate(() => {
  const w=window.gzl1.current.scene.getObjectByName('Regional waterways');
  const uv=w.geometry.attributes.uv; const arr=[]; for(let i=0;i<Math.min(8,uv.count);i++) arr.push([+uv.getX(i).toFixed(2),+uv.getY(i).toFixed(2)]);
  let min=Infinity,max=-Infinity; for(let i=0;i<uv.count;i++){const v=uv.getX(i); if(v<min)min=v; if(v>max)max=v;}
  const t=w.material.uniforms.normalSampler.value;
  return {uvCount:uv.count, sample:arr, uMin:+min.toFixed(2), uMax:+max.toFixed(2), tex:{wrap:[t.wrapS,t.wrapT], repeat:[t.repeat.x,t.repeat.y], colorSpace:t.colorSpace, flipY:t.flipY, img:t.image?.width}, size:w.material.uniforms.size?.value, distortion:w.material.uniforms.distortionScale.value, alpha:w.material.uniforms.alpha.value };
})));
await browser.close();
