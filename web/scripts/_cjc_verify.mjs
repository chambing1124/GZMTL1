import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--enable-gpu', '--use-angle=d3d11'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=CJC&start=street', { waitUntil: 'load', timeout: 60000 });
await p.waitForFunction(() => window.__gzl1Ready === true, null, { timeout: 120000 });
const base = await p.evaluate(() => {
  const g = window.gzl1; document.querySelector('.paused')?.classList.remove('visible'); g.engine.start();
  const pl = g.player; const sx = pl.position.x, ez = pl.position.z + 12, gateZ = ez - 51;
  return { sx, gateZ };
});
const { sx, gateZ } = base;
const shot = async (n) => { await p.waitForTimeout(500); await p.screenshot({ path: 'C:/Users/18312/GZL1_Project/.dream-loop/' + n }); };
// open state
await p.evaluate(([x, z]) => window.gzl1.player.teleport(x, z, 0, -0.02), [sx, gateZ + 6]);
await p.waitForTimeout(1400);
await shot('v_open_6m.png');
const openRot = await p.evaluate(() => window.gzl1.current.cjcDoors.map(d => +d.pivot.rotation.y.toFixed(2)));
// shut state: park the trigger, wait for the leaves
await p.evaluate(([x, z]) => { window.gzl1.current.cjcGate.set(x, 0, z + 500); window.gzl1.player.teleport(x, z, 0, -0.02); }, [sx, gateZ + 6]);
await p.waitForTimeout(2400);
await shot('v_shut_6m.png');
// walk into shut gate
await p.evaluate(() => { window.gzl1.input.keys.add('KeyW'); });
await p.waitForTimeout(4000);
await p.evaluate(() => { window.gzl1.input.keys.delete('KeyW'); });
await p.waitForTimeout(300);
const hit = await p.evaluate(() => ({ z: +window.gzl1.player.position.z.toFixed(2), y: +window.gzl1.player.position.y.toFixed(2) }));
await shot('v_shut_walk.png');
// open it and walk through
await p.evaluate(([x, z]) => { window.gzl1.current.cjcGate.set(x, 0.18, z); window.gzl1.player.teleport(x, z + 6, 0, -0.02); }, [sx, gateZ]);
await p.waitForTimeout(1800);
await p.evaluate(() => { window.gzl1.input.keys.add('KeyW'); });
await p.waitForTimeout(5000);
await p.evaluate(() => { window.gzl1.input.keys.delete('KeyW'); });
await p.waitForTimeout(300);
const through = await p.evaluate(() => ({ z: +window.gzl1.player.position.z.toFixed(2), y: +window.gzl1.player.position.y.toFixed(2) }));
await shot('v_through.png');
console.log(JSON.stringify({ sx, gateZ, openRot, shutStop: hit, through, dzShut: +(hit.z - gateZ).toFixed(2), dzThrough: +(through.z - gateZ).toFixed(2), errs: errs.slice(0, 3) }));
await b.close();
