import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await page.addInitScript(() => { const s = JSON.parse(localStorage.getItem('gzl1.settings')||'{}'); localStorage.setItem('gzl1.settings', JSON.stringify({...s, quality:'high', headBob:false})); });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=TYXL&exit=B', { waitUntil:'load' });
await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 120000 });
await page.waitForTimeout(1500);
const info = await page.evaluate(() => {
  const w = window.gzl1.current.scene.getObjectByName('Regional waterways');
  if (!w) return null;
  w.geometry.computeBoundingBox();
  const b = w.geometry.boundingBox.clone().applyMatrix4(w.matrixWorld);
  return { isWater: !!w.isWater, y: +w.position.y.toFixed(2), center: {x:+((b.min.x+b.max.x)/2).toFixed(0), z:+((b.min.z+b.max.z)/2).toFixed(0)}, size: {x:+(b.max.x-b.min.x).toFixed(0), z:+(b.max.z-b.min.z).toFixed(0)}, uniforms: Object.keys(w.material.uniforms||{}) };
});
console.log(JSON.stringify(info));
if (info) {
  const {center} = info;
  await page.evaluate(([x,z]) => window.gzl1.player.teleport(x, z - 900, Math.PI, -0.08), [center.x, center.z]);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'C:/Users/18312/GZL1_Project/.tmp/water.png' });
}
await browser.close();