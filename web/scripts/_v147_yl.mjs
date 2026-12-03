
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const logs=[]; p.on('console',m=>{ const t=m.text(); if(t.includes('yanglou')) logs.push(t.slice(0,120)); });
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=DSK&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3200);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(500);
const yl = await p.evaluate(()=>window.gzl1.current.yanglouA ?? null);
console.log('yanglouA', JSON.stringify(yl), 'logs', JSON.stringify(logs));
if (yl) {
  await p.evaluate(({yl})=>{ window.gzl1.player.teleport(yl.x, yl.z + 11, 0, 0.02); },{yl});
  await p.waitForTimeout(1800);
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/YL_A1.png'});
  const pos = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(1)));
  console.log(JSON.stringify({pos}));
}
await b.close();
