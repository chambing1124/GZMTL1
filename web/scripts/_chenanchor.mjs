import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=CJC&exit=E', { waitUntil: 'load' });
await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
await page.waitForTimeout(800);
const r = await page.evaluate(() => {
  const THREE = window.gzl1.THREE ?? null;
  const g = window.gzl1.current.scene.getObjectByName('landmarks');
  const obj = g.children[0];
  obj.updateMatrixWorld(true);
  const V = obj.position.constructor;
  const pts = { hall: [0, -1.0, -2.6], desk: [8.6, -1.0, 21.4], gate: [0, -1.0, 26], court: [0, -1.0, 33], side: [-25, -1.0, -7] };
  const out = {};
  for (const [k, p] of Object.entries(pts)) {
    const v = new V(p[0], p[1], p[2]).applyMatrix4(obj.matrixWorld);
    out[k] = { wx: +v.x.toFixed(2), wy: +v.y.toFixed(2), wz: +v.z.toFixed(2), tx: +v.x.toFixed(2), ty: +(-v.z).toFixed(2) };
  }
  return { yaw: +obj.rotation.y.toFixed(3), pos: {x:+obj.position.x.toFixed(2), y:+obj.position.y.toFixed(2), z:+obj.position.z.toFixed(2)}, out };
});
console.log(JSON.stringify(r));
await browser.close();
