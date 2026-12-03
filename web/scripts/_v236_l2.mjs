
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=TYXL&start=station',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(600);
await p.evaluate(()=>{ const c=window.gzl1.current; c.trainCountdown=1; window.gzl1.player.teleport(c.origin.x - 8, c.trainZ - 9, Math.PI, 0.0); });
await p.waitForTimeout(12000);
// 抬高视角、靠近一点
await p.evaluate(()=>{ const c=window.gzl1.current; window.gzl1.player.teleport(c.origin.x - 8, c.trainZ - 4.5, Math.PI, 0.12); });
await p.waitForTimeout(1500);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/TRAIN_L2.png'});
console.log('ok');
await b.close();
