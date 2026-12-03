import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem('gzl1.settings', JSON.stringify({ quality: 'medium', headBob: false })));
await page.goto('http://localhost:5173/?lang=zh&hud=0&scene=city&station=CJC&exit=E', { waitUntil: 'load' });
await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
const r = await page.evaluate(() => {
  const c = window.gzl1.current;
  const lmRoot = c.scene.getObjectByName('landmarks').children[0];
  lmRoot.updateMatrixWorld(true);
  const m = lmRoot.matrixWorld.elements; // column-major
  const toW = (x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
  const col = c.collision;
  const P = window.gzl1.player.position.constructor;
  const step = 0.5, x0 = -42, x1 = 42, z0 = -32, z1 = 46;
  const nx = Math.round((x1 - x0) / step) + 1, nz = Math.round((z1 - z0) / step) + 1;
  const free = new Uint8Array(nx * nz), reach = new Uint8Array(nx * nz), hgt = new Float32Array(nx * nz);
  const W = [];
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const [wx, , wz] = toW(x0 + i * step, 0, z0 + j * step);
      W.push([wx, wz]);
      const p = new P(wx, 0, wz);
      col.resolve(p, 0.3);
      free[j * nx + i] = Math.hypot(p.x - wx, p.z - wz) < 0.02 ? 1 : 0;
    }
  // BFS from in front of the gate (local z = 44) with height steps (floors), like the player
  const fy = new Float32Array(nx * nz).fill(NaN);
  const start = Math.round((44 - z0) / step) * nx + Math.round((0 - x0) / step);
  const q = [start];
  reach[start] = 1;
  fy[start] = 0;
  while (q.length) {
    const k = q.shift();
    const i = k % nx, j = (k - i) / nx;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
      const kk = jj * nx + ii;
      if (reach[kk] || !free[kk]) continue;
      const [ax, az] = W[k], [bx, bz] = W[kk];
      if (col.crosses(ax, az, bx, bz)) continue;
      const y = c.floorAt(bx, bz, fy[k]) ?? 0;
      reach[kk] = 1;
      fy[kk] = y;
      q.push(kk);
    }
  }
  for (let k = 0; k < nx * nz; k++) hgt[k] = Number.isNaN(fy[k]) ? -1 : fy[k];
  return { nx, nz, step, x0, z0, free: Array.from(free), reach: Array.from(reach), hgt: Array.from(hgt), segs: col.size };
});
writeFileSync('../.tmp/chen_walk.json', JSON.stringify(r));
console.log('cells', r.nx * r.nz, 'free', r.free.reduce((a, b) => a + b, 0), 'reachable', r.reach.reduce((a, b) => a + b, 0), 'segments', r.segs, errors.length ? errors : 'no errors');
// screenshots: gate, moon platform stairs, main hall, side hall, corridor
const shots = [['gate', [0, 34, 0, 0.05]], ['platform', [-6, 10, 0.3, 0]], ['stairs', [-16, 8.8, -Math.PI / 2 + 0.25, -0.1]], ['mainhall', [0, 3.2, 0, 0]], ['sidehall', [-25, -12.5 + 15.5, 0, -0.05]], ['corridor', [-36.8, 20, 0, 0]], ['rearhall', [0, -17, 0, 0.05]]];
for (const [n, [lx, lz, lyaw, pitch]] of shots) {
  await page.evaluate(({ lx, lz, lyaw, pitch }) => {
    const c = window.gzl1.current;
    const lmRoot = c.scene.getObjectByName('landmarks').children[0];
    const v = lmRoot.localToWorld(new lmRoot.position.constructor(lx, 0, lz));
    window.gzl1.player.teleport(v.x, v.z, lmRoot.rotation.y + lyaw, pitch);
  }, { lx, lz, lyaw, pitch });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `../.tmp/chenfix_${n}.png` });
}
await browser.close();
