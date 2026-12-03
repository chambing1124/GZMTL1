
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=concourse&station=CJC',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(800);
// 站在洞口旁俯视
await p.evaluate(()=>{ window.gzl1.player.teleport(10.5, 0.1, 0.2, -0.35); });
await p.waitForTimeout(1600);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/VOID_RIM.png'});
console.log('ok');
await b.close();
