import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1280,height:720}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=CJC',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await p.evaluate(()=>{const pl=window.gzl1.player;pl.yaw=-Math.PI/2;pl.pitch=0;pl.position.set(-108,-8.6,10);document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();});
for(let i=0;i<50;i++){await p.waitForTimeout(500);if(i%2===0)await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();const pl=window.gzl1.player;pl.yaw=-Math.PI/2;pl.pitch=0;});}
await p.evaluate(()=>{const pl=window.gzl1.player;pl.yaw=-Math.PI/2;pl.pitch=0;});
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/livery_psd.png'});
console.log(JSON.stringify({st:await p.evaluate(()=>window.gzl1.current.trainState),errs:errs.slice(0,3)}));await b.close();
