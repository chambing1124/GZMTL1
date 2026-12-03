import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=TYXL&exit=B', { waitUntil:'load' });
await page.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await page.waitForTimeout(1000);
await page.evaluate(() => {
  const w=window.gzl1.current.scene.getObjectByName('Regional waterways');
  w.material.uniforms.waterColor.value.setHex(0xff0000);
  w.material.uniforms.distortionScale.value=8;
  window.gzl1.player.teleport(-108, 2800, Math.PI, -0.55);
});
await page.waitForTimeout(1500);
await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/water_red.png' });
console.log('done');
await browser.close();
