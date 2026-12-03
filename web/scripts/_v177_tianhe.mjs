
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const logs=[]; p.on('console',m=>{ const t=m.text(); if(t.includes('tianhe')) logs.push(t.slice(0,120)); });
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=DSK&start=street',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(600);
const th = await p.evaluate(()=>window.gzl1.current.tianhe ? {x:window.gzl1.current.tianhe.x, z:window.gzl1.current.tianhe.z, pods:window.gzl1.current.tianhe.pods.length} : null);
console.log('tianhe', JSON.stringify(th), 'logs', JSON.stringify(logs));
if (th) {
  await p.evaluate(({th})=>{ window.gzl1.player.teleport(th.x, th.z - 90, 0, 0.05); },{th});
  await p.waitForTimeout(2200);
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/TH_AERIAL.png'});
  const pos = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(1)));
  console.log('pos', JSON.stringify(pos));
}
await b.close();
