
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=platform&station=XMK&arrival=escalator',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(2000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
const shot = async (n,x,z,yaw,pitch,y) => {
  await p.evaluate(({x,z,yaw,pitch,y})=>{const pl=window.gzl1.player; pl.teleport(x,z,yaw,pitch); pl.position.y=y;},{x,z,yaw,pitch,y});
  await p.waitForTimeout(900);
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/'+n+'.png'});
};
await shot('P1_hall', 9.0, 1.4, -Math.PI/2, 0.03, 5.25);
await shot('P2_gates', 34, 2.0, -Math.PI/2, 0.02, 5.25);
await shot('P3_plat', 20, 1.4, -Math.PI/2, 0.03, 0);
const fps = await p.evaluate(()=>new Promise(r=>{let n=0;const t0=performance.now();const tick=()=>{n++; if(performance.now()-t0<1200) requestAnimationFrame(tick); else r(Math.round(n/((performance.now()-t0)/1000)));}; requestAnimationFrame(tick);}));
console.log(JSON.stringify({fps, errs:errs.slice(0,3)}));
await b.close();
