
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=LSLY&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3200);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(600);
// 从门口往里看（门在 x≈153.6，站门外 4m）
await p.evaluate(()=>{ window.gzl1.player.teleport(158, -174.5, 1.62, 0.0); });
await p.waitForTimeout(2000);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/LSLY_P1_door.png'});
// 厅内
await p.evaluate(()=>{ window.gzl1.player.teleport(147, -174.5, 1.62, 0.0); });
await p.waitForTimeout(1600);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/LSLY_P2_inside.png'});
// 圆楼内
await p.evaluate(()=>{ window.gzl1.player.teleport(221.5 + 46*0.8125, -12.02 - 288*0.8125, 0.8, 0.0); });
await p.waitForTimeout(1600);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/LSLY_P3_rot.png'});
const fps = await p.evaluate(()=>new Promise(r=>{let n=0;const t0=performance.now();const tick=()=>{n++; if(performance.now()-t0<1500) requestAnimationFrame(tick); else r(Math.round(n/((performance.now()-t0)/1000)));}; requestAnimationFrame(tick);}));
console.log(JSON.stringify({fps}));
await b.close();
