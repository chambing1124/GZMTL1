
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=concourse&station=CJC',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(800);
const ids = await p.evaluate(()=>window.gzl1.interactor.list().map(i=>i.id).filter(x=>/esc/.test(x)));
console.log('escalator interactors:', JSON.stringify(ids));
// 站到下行扶梯口
await p.evaluate(()=>{ window.gzl1.player.teleport(9.4, 0.1, 0, 0); });
await p.waitForTimeout(1200);
const before = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(1)));
const foc = await p.evaluate(()=>window.gzl1.interactor.focused?.id ?? null);
await p.evaluate(()=>window.gzl1.interactor.activate());
await p.waitForTimeout(4200);
const after = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(1)));
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/ESC_RIDE.png'});
console.log(JSON.stringify({before, foc, after}));
await b.close();
