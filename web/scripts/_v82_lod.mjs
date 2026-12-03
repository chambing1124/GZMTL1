
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=XMK',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(1800);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
const shot = async (n,x,z,yaw,pitch=0.02,y=1.7) => {
  await p.evaluate(({x,z,yaw,pitch,y})=>{const pl=window.gzl1.player; pl.teleport(x,z,yaw,pitch); pl.position.y=y;},{x,z,yaw,pitch,y});
  await p.waitForTimeout(1200);
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/'+n+'.png'});
};
await shot('L1_east', 140, -47.3, -1.35);
const vis = await p.evaluate(()=>{const c=window.gzl1.current; return { n:c.farLod?.length ?? 0, vis:(c.farLod||[]).filter(f=>f.m.visible).length };});
await shot('L2_near', 300, -47.3, -1.35);
const vis2 = await p.evaluate(()=>{const c=window.gzl1.current; return { vis:(c.farLod||[]).filter(f=>f.m.visible).length };});
const fps = await p.evaluate(()=>new Promise(r=>{let n=0;const t0=performance.now();const tick=()=>{n++; if(performance.now()-t0<1500) requestAnimationFrame(tick); else r(Math.round(n/((performance.now()-t0)/1000)));}; requestAnimationFrame(tick);}));
console.log(JSON.stringify({vis, vis2, fps, errs:errs.slice(0,2)}));
await b.close();
