import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1280,height:720}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=XL',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await p.bringToFront();await p.mouse.click(600,350);await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();window.gzl1.input.keys.add('KeyW');});
const shots=[6000,8000,10000,12000];
let prev=0;
for(const t of shots){await p.waitForTimeout(t-prev);prev=t;await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();});await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/xl_walk_'+t+'.png'});}
await p.evaluate(()=>window.gzl1.input.keys.delete('KeyW'));
console.log(JSON.stringify({pos:await p.evaluate(()=>window.gzl1.player.position.toArray()),errs:errs.slice(0,3)}));await b.close();
