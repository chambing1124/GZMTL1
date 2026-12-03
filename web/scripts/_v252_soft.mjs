
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:960,height:540}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=CJC&start=street',{waitUntil:'load',timeout:90000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:110000});
await p.waitForTimeout(1500);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(400);
const o = await p.evaluate(()=>{ const c=window.gzl1.current; return {x:c.origin.x, z:c.origin.z}; });
// 传送到 280m 外的空地
await p.evaluate(({o})=>{ window.gzl1.player.teleport(o.x + 280, o.z - 140, -Math.PI/2, 0); },{o});
await p.waitForTimeout(2500);
const after = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(1)));
const toast = await p.evaluate(()=>document.querySelector('.toast, .ui-toast, [class*=toast]')?.textContent?.slice(0,60) ?? null);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/SOFT_EDGE.png'});
console.log(JSON.stringify({origin:o, after, toast}));
await b.close();
