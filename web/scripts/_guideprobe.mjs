import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});const p=await b.newPage({viewport:{width:1100,height:650}});
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=XL',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await p.evaluate(()=>{const w=window.gzl1.current;const pl=window.gzl1.player;pl.position.set(w.origin.x+75,0.18,w.origin.z);document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();});
await p.waitForTimeout(1200);
const d=await p.evaluate(()=>({zone:window.gzl1.current.zone, guide:window.gzl1.current.guide?{goals:window.gzl1.current.guide.goals.length,goal:window.gzl1.current.guide.goal?.id}:null, dom:[...document.querySelectorAll('.guide')].map(e=>({text:e.innerText,display:getComputedStyle(e).display}))}));
console.log(JSON.stringify(d));await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/xl_guide_street.png'});await b.close();
