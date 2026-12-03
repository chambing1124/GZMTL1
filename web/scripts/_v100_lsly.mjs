
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const logs=[]; p.on('console',m=>{ if(m.type()==='error') logs.push(m.text().slice(0,160)); });
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=LSLY',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(2500);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
const info = await p.evaluate(()=>{
  const o = window.gzl1.current;
  return { origin: o.origin?.toArray?.() ?? null, lm: o.landmarkAt?.toArray?.() ?? null };
});
await p.evaluate(({lm})=>{ const pl=window.gzl1.player; pl.teleport(lm.x, lm.z - 26, 0, 0); pl.position.y=1.7; },{lm:info.lm});
await p.waitForTimeout(1500);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/LSLY_park.png'});
console.log(JSON.stringify({info, logs: logs.slice(0,4)}));
await b.close();
