import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});const p=await b.newPage({viewport:{width:1000,height:600}});
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=CJC&start=street',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await p.evaluate(()=>{const lm=window.gzl1.current.landmarkAt;const pl=window.gzl1.player;pl.teleport(lm.x,lm.z+6,0,0.08);document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();});
await p.waitForTimeout(900);await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/cjc_front.png'});await b.close();
