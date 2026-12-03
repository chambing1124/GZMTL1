
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=LSLY&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3200);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(500);
// 地面近景
await p.evaluate(()=>{ window.gzl1.player.teleport(221.5, -50, 0, 0.28); });
await p.waitForTimeout(2000);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/LSLY_J1.png'});
// 走查：纪念堂门口（东面向 +X，门在 x≈153.6）
const hall = { x: 155, z: -174.5 };
await p.evaluate(({hall})=>{ window.gzl1.player.teleport(hall.x, hall.z, 0, 0); },{hall});
await p.waitForTimeout(1200);
const inside = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(1)));
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/LSLY_J2.png'});
console.log(JSON.stringify({inside}));
await b.close();
