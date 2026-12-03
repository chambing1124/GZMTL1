
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=LSLY&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3200);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(500);
await p.evaluate(()=>{ window.gzl1.player.teleport(221.5, -60, 0, 0.12); });
await p.waitForTimeout(2200);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/LSLY_I1.png'});
await p.evaluate(()=>{ window.gzl1.player.teleport(218, -150, 0.15, 0.30); });
await p.waitForTimeout(1800);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/LSLY_I2.png'});
console.log("ok");
await b.close();
