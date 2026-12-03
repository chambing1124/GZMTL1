
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=TYXL&start=street',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4500);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(600);
const th = await p.evaluate(()=>window.gzl1.current.tianhe ? {x:window.gzl1.current.tianhe.x, z:window.gzl1.current.tianhe.z} : null);
const lm = await p.evaluate(()=>window.gzl1.current.landmarkAt ? window.gzl1.current.landmarkAt.toArray().map(v=>+v.toFixed(1)) : null);
console.log('tianhe', JSON.stringify(th), 'landmarkAt', JSON.stringify(lm));
await p.evaluate(({th})=>{ window.gzl1.player.teleport(th.x, th.z - 85, Math.PI, 0.05); },{th});
await p.waitForTimeout(2400);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/TYXL_SLOT.png'});
await b.close();
