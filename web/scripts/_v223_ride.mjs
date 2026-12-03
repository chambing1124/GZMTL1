
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const steps=[];
const snap = async (l) => { const s = await p.evaluate(()=>({z:window.gzl1.current.zone, p:window.gzl1.player.position.toArray().map(v=>+v.toFixed(1)), f:window.gzl1.interactor.focused?.id ?? null})); steps.push([l,s.z,s.p,s.f]); };
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=TYXL&start=station',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4500);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(800);
// 站到扶梯交互点旁（origin.x+10.4, origin.z-3）
await p.evaluate(()=>{ const o = window.gzl1.current.origin; window.gzl1.player.teleport(o.x + 10.4, o.z - 3, 0, 0.0); });
await p.waitForTimeout(1200);
await snap('站到扶梯口');
await p.evaluate(()=>window.gzl1.interactor.activate());
await p.waitForTimeout(4200);
await snap('按 E 后');
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/CHAIN_RIDE.png'});
console.log(JSON.stringify(steps));
await b.close();
