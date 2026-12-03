
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=DSK&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(400);
const A = await p.evaluate(()=>window.gzl1.current.yanglouA);
await p.evaluate(({A})=>{ window.gzl1.player.teleport(A.x, A.z - 22, Math.PI, 0.16); },{A});
await p.waitForTimeout(1700);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/YL_A_11.png'});
await p.evaluate(({A})=>{ window.gzl1.player.teleport(A.x - 3, A.z - 34, Math.PI, 0.12); },{A});
await p.waitForTimeout(1500);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/YL_AB_11.png'});
console.log('ok');
await b.close();
