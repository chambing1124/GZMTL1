
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=XMK',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(2000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
const fpsAt = async (x,z,yaw,name) => {
  await p.evaluate(({x,z,yaw})=>{const pl=window.gzl1.player; pl.teleport(x,z,yaw,0.02); pl.position.y=1.7;},{x,z,yaw});
  await p.waitForTimeout(1200);
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/'+name+'.png'});
  return await p.evaluate(()=>new Promise(r=>{let n=0;const t0=performance.now();const tick=()=>{n++; if(performance.now()-t0<1500) requestAnimationFrame(tick); else r(Math.round(n/((performance.now()-t0)/1000)));}; requestAnimationFrame(tick);}));
};
const w = await fpsAt(118,-50.5,1.35,'Y1_west');
const f = await fpsAt(195.8,-46,Math.PI,'Y2_front');
console.log(JSON.stringify({west:w, front:f}));
await b.close();
