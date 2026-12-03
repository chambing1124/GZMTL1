import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=TYXL&exit=B', { waitUntil:'load' });
await page.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await page.waitForTimeout(1000);
console.log(JSON.stringify(await page.evaluate(() => {
  const w=window.gzl1.current.scene.getObjectByName('Regional waterways');
  const u=w.material.uniforms;
  return { waterColor:u.waterColor?.value.getHexString(), distortion:u.distortionScale?.value, fog:u.fogColor?true:false, sun:u.sunDirection?.value.toArray().map(x=>+x.toFixed(2)), tex:!!u.normalSampler?.value, texImg:u.normalSampler?.value?.image?{w:u.normalSampler.value.image.width,h:u.normalSampler.value.image.height}:null, time:u.time?.value};
})));
await browser.close();
