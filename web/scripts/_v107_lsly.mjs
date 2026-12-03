
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=LSLY&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(2500);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
const r1 = await p.evaluate(()=>{ const pl=window.gzl1.player; pl.teleport(120, -4, 0, 0); return [pl.position.x, pl.position.y, pl.position.z]; });
await p.waitForTimeout(600);
const r2 = await p.evaluate(()=>{ const pl=window.gzl1.player; return [pl.position.x, pl.position.y, pl.position.z]; });
const r3 = await p.evaluate(()=>{ const pl=window.gzl1.player; pl.teleport(221.5, 5.5, 0, 0); return [pl.position.x, pl.position.y, pl.position.z]; });
await p.waitForTimeout(600);
const r4 = await p.evaluate(()=>{ const pl=window.gzl1.player; return [pl.position.x, pl.position.y, pl.position.z]; });
console.log(JSON.stringify({ street: r2, park: r4, immediatePark: r3 }));
await b.close();
