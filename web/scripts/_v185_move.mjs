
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
const pos = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(1)));
console.log('tianhe', JSON.stringify(th), 'player', JSON.stringify(pos));
if (th) {
  await p.evaluate(({th})=>{ window.gzl1.player.teleport(th.x - 4, th.z - 95, Math.PI, 0.08); },{th});
  await p.waitForTimeout(2400);
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/TYXL_CLOSE.png'});
  const p2 = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(1)));
  console.log('after tp', JSON.stringify(p2));
}
await b.close();
