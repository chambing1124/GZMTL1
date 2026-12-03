
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const errs=[]; p.on('pageerror',e=>errs.push(e.message));
const res=[];
for (const key of ["XMK","DSK"]) {
  await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station='+key,{waitUntil:'load',timeout:120000});
  await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
  await p.waitForTimeout(1800);
  await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
  const o = await p.evaluate(()=>({ox:window.gzl1.current.origin.x, oz:window.gzl1.current.origin.z}));
  await p.evaluate(({ox,oz})=>{const pl=window.gzl1.player; pl.teleport(ox+90, oz-3, -1.35, 0.02); pl.position.y=1.7;},{ox:o.ox,oz:o.oz});
  await p.waitForTimeout(1200);
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/SK_'+key+'.png'});
  const fps = await p.evaluate(()=>new Promise(r=>{let n=0;const t0=performance.now();const tick=()=>{n++; if(performance.now()-t0<1200) requestAnimationFrame(tick); else r(Math.round(n/((performance.now()-t0)/1000)));}; requestAnimationFrame(tick);}));
  res.push({key, fps});
}
console.log(JSON.stringify({res, errs:errs.slice(0,3)}));
await b.close();
