import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});const p=await b.newPage({viewport:{width:1200,height:700}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=platform&station=XL',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await p.evaluate(()=>{const pl=window.gzl1.player;pl.position.set(45,5.25,1.45);pl.yaw=-Math.PI/2;pl.pitch=0;document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();});
await p.waitForTimeout(800);await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/xl_merged_hall.png'});
console.log(JSON.stringify({id:await p.evaluate(()=>window.gzl1.current?.id),pos:await p.evaluate(()=>window.gzl1.player.position.toArray()),errs:errs.slice(0,3)}));await b.close();
