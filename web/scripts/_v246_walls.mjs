
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:960,height:540}});
const res=[];
for (const st of ['CJC','XMK','LSLY','DSK','XL','TYXL']) {
  await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station='+st+'&start=street',{waitUntil:'load',timeout:180000});
  await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
  await p.waitForTimeout(2200);
  await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
  await p.waitForTimeout(400);
  const o = await p.evaluate(()=>{ const c=window.gzl1.current; return {x:c.origin.x, z:c.origin.z}; });
  // 从 origin.x+150 向东走 2 秒，看能走多远
  await p.evaluate(({o})=>{ window.gzl1.player.teleport(o.x + 150, o.z, -Math.PI/2, 0); },{o});
  await p.waitForTimeout(500);
  const before = await p.evaluate(()=>window.gzl1.player.position.x);
  await p.keyboard.down('KeyW');
  await p.waitForTimeout(2200);
  await p.keyboard.up('KeyW');
  await p.waitForTimeout(300);
  const after = await p.evaluate(()=>window.gzl1.player.position.x);
  // 再看朝 -Z 方向
  await p.evaluate(({o})=>{ window.gzl1.player.teleport(o.x, o.z - 200, Math.PI, 0); },{o});
  await p.waitForTimeout(500);
  const bz = await p.evaluate(()=>window.gzl1.player.position.z);
  await p.keyboard.down('KeyW');
  await p.waitForTimeout(2200);
  await p.keyboard.up('KeyW');
  await p.waitForTimeout(300);
  const az = await p.evaluate(()=>window.gzl1.player.position.z);
  res.push({ st, ox:+o.x.toFixed(0), oz:+o.z.toFixed(0), dxFrom:+before.toFixed(1), dxTo:+after.toFixed(1), dzFrom:+bz.toFixed(1), dzTo:+az.toFixed(1) });
}
console.log(JSON.stringify(res));
await b.close();
