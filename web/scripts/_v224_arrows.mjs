
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const logs=[]; p.on('console',m=>{ const t=m.text(); if(t.includes('tianhe')||t.includes('列车')) logs.push(t.slice(0,60)); });
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=TYXL&start=street',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4500);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(600);
const th = await p.evaluate(()=>({x:window.gzl1.current.tianhe.x, z:window.gzl1.current.tianhe.z}));
await p.evaluate(({th})=>{ window.gzl1.player.teleport(th.x, th.z + 96, 0, 0.02); },{th});
await p.waitForTimeout(2500);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/TYXL_ARROWS.png'});
console.log(JSON.stringify(logs));
await b.close();
