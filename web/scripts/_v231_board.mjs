
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=TYXL&start=station',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(800);
// 站到看板前
await p.evaluate(()=>{ const o = window.gzl1.current.origin; window.gzl1.player.teleport(o.x + 6, o.z + 10, Math.PI, 0.06); });
await p.waitForTimeout(2000);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/BOARD_TWO.png'});
const txt = await p.evaluate(()=>document.querySelector('.board, #board, [class*=board]')?.textContent?.slice(0,120) ?? null);
console.log(JSON.stringify({txt}));
await b.close();
