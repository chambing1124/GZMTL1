import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=TYXL&exit=B', { waitUntil:'load' });
await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 120000 });
await page.waitForTimeout(1000);
console.log(JSON.stringify(await page.evaluate(() => {
  const w = window.gzl1.current.scene.getObjectByName('Regional waterways');
  w.geometry.computeBoundingBox();
  const b = w.geometry.boundingBox;
  const pos = w.geometry.attributes.position;
  const sample = [];
  for (let i=0;i<Math.min(6,pos.count);i++) sample.push([pos.getX(i).toFixed(1),pos.getY(i).toFixed(1),pos.getZ(i).toFixed(1)]);
  return { type:w.type, isWater:!!w.isWater, rot:[w.rotation.x,w.rotation.y,w.rotation.z], pos:[w.position.x,w.position.y,w.position.z], bb:{min:[b.min.x,b.min.y,b.min.z],max:[b.max.x,b.max.y,b.max.z]}, count:pos.count, sample, mat:w.material.type, side:w.material.side, visible:w.visible, parent:w.parent?.name };
})));
await browser.close();
