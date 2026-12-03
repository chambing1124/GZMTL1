import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
await page.goto('http://localhost:5173/?lang=zh&scene=city&station=CJC&exit=E', { waitUntil: 'load' });
await page.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 90000 });
const r = await page.evaluate(() => {
  const c = window.gzl1.current;
  const lmRoot = c.scene.getObjectByName('landmarks').children[0];
  lmRoot.updateMatrixWorld(true);
  const m = lmRoot.matrixWorld.elements;
  const toW = (x, z) => [m[0]*x + m[8]*z + m[12], m[2]*x + m[10]*z + m[14]];
  const col = c.collision;
  const P = window.gzl1.player.position.constructor;
  const step = 0.5, x0=-42, x1=42, z0=-32, z1=46;
  const nx = Math.round((x1-x0)/step)+1, nz = Math.round((z1-z0)/step)+1;
  const free = new Uint8Array(nx*nz), reach = new Uint8Array(nx*nz), fy = new Float32Array(nx*nz).fill(NaN);
  const W = [];
  for (let j=0;j<nz;j++) for (let i=0;i<nx;i++) {
    const [wx,wz] = toW(x0+i*step, z0+j*step); W.push([wx,wz]);
    const p = new P(wx,0,wz); col.resolve(p,0.3);
    free[j*nx+i] = Math.hypot(p.x-wx,p.z-wz) < 0.02 ? 1 : 0;
  }
  const start = Math.round((44-z0)/step)*nx + Math.round((0-x0)/step);
  const q=[start]; reach[start]=1; fy[start]=0;
  while(q.length){ const k=q.shift(); const i=k%nx, j=(k-i)/nx;
    for (const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]]) { const ii=i+di, jj=j+dj; if(ii<0||jj<0||ii>=nx||jj>=nz) continue; const kk=jj*nx+ii; if(reach[kk]||!free[kk]) continue; const [ax,az]=W[k],[bx,bz]=W[kk]; if(col.crosses(ax,az,bx,bz)) continue; const y=c.floorAt(bx,bz,fy[k])??0; reach[kk]=1; fy[kk]=y; q.push(kk); } }
  const i = Math.round((0-x0)/step), j = Math.round((1.2-z0)/step);
  const near = [];
  for (let dj=-4;dj<=4;dj++) for (let di=-4;di<=4;di++){ const ii=i+di,jj=j+dj; if(ii<0||jj<0||ii>=nx||jj>=nz)continue; const k=jj*nx+ii; if(reach[k]) near.push([di*step, dj*step, +fy[k].toFixed(2)]); }
  return { check: { reach: reach[j*nx+i], y: fy[j*nx+i], free: free[j*nx+i] }, near: near.slice(0,12), reachable: reach.reduce((a,b)=>a+b,0) };
});
console.log(JSON.stringify(r));
await browser.close();