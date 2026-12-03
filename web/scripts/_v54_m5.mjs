
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const keys=process.argv.slice(2);
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const out=[];
for (const key of keys) {
  const p=await b.newPage({viewport:{width:1280,height:720}});
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station='+key,{waitUntil:'load',timeout:120000});
  await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
  await p.waitForTimeout(1500);
  await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
  const o = await p.evaluate(()=>({ox:window.gzl1.current.origin.x, oz:window.gzl1.current.origin.z}));
  await p.evaluate(({ox,oz})=>{const pl=window.gzl1.player; pl.teleport(ox+90.5, oz+2.5, 0, 0.05); pl.position.y=1.7;},{ox:o.ox,oz:o.oz});
  await p.waitForTimeout(900);
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/M5_'+key+'.png'});
  out.push({key, ok:true, errs:errs.slice(0,2)});
  await p.close();
}
console.log(JSON.stringify(out));
await b.close();
