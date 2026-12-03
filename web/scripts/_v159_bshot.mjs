
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=DSK&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(400);
const yb = await p.evaluate(()=>window.gzl1.current.yanglouB);
// 街上正对 B（朝 +Z，yaw = π）
await p.evaluate(({yb})=>{ window.gzl1.player.teleport(yb.x, yb.z - 18, Math.PI, 0.10); },{yb});
await p.waitForTimeout(1800);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/YL_B_FACE.png'});
// 2F 阳台高度看进去
await p.evaluate(({yb})=>{ const pl=window.gzl1.player; pl.teleport(yb.x, yb.z - 7.5, Math.PI, 0.0); pl.position.y = yb.floors[0]; },{yb});
await p.waitForTimeout(1500);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/YL_B_INSIDE.png'});
const pos = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(2)));
console.log(JSON.stringify({pos}));
await b.close();
