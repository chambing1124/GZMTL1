
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=TYXL&start=station',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(600);
// 让主列车立即到站
await p.evaluate(()=>{ window.gzl1.current.trainCountdown = 1; });
await p.waitForTimeout(11000);
// 站在站台看向列车
await p.evaluate(()=>{ const o = window.gzl1.current.origin; window.gzl1.player.teleport(o.x - 10, o.z + 14, Math.PI*0.5, 0.02); });
await p.waitForTimeout(1800);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/TRAIN_LIVERY.png'});
const st = await p.evaluate(()=>({st:window.gzl1.current.trainState, vis:!!window.gzl1.current.carGroup?.visible}));
console.log(JSON.stringify(st));
await b.close();
