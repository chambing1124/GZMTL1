
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const errs=[]; p.on('pageerror',e=>errs.push(e.message));
for (const key of ["XMK","CJC"]) {
  await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station='+key,{waitUntil:'load',timeout:120000});
  await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
  await p.waitForTimeout(1800);
  await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
  const back = await p.evaluate(()=>window.gzl1.current.xmkBackAt?.toArray?.() ?? null);
  if (!back) { continue; }
  await p.evaluate(({back})=>{const pl=window.gzl1.player; pl.teleport(back[0], back[2]-4.5, 0, 0.05); pl.position.y=1.7;},{back});
  await p.waitForTimeout(1200);
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/MG_'+key+'.png'});
}
console.log(JSON.stringify({errs:errs.slice(0,3)}));
await b.close();
