
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=CJC&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(500);
const lm = await p.evaluate(()=>window.gzl1.current.landmarkAt.toArray());
// 站到讲解员旁边（landmarkAt + 3.2, +2.6），距离 1.5m
await p.evaluate(({lm})=>{ window.gzl1.player.teleport(lm[0] + 3.2, lm[2] + 4.0, 0.2, 0.0); },{lm});
await p.waitForTimeout(1600);
const f = await p.evaluate(()=>window.gzl1.interactor.focused?.id ?? null);
await p.evaluate(()=>window.gzl1.interactor.activate());
await p.waitForTimeout(700);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/GUIDE_CJC2.png'});
console.log(JSON.stringify({lm, f}));
await b.close();
