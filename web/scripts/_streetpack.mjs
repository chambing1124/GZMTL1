import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1280,height:720}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=XMK',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await p.evaluate(()=>{const w=window.gzl1.current;const pl=window.gzl1.player;pl.position.set(w.origin.x+75,0.18,w.origin.z);pl.yaw=-Math.PI/2;pl.pitch=0.02;const el=[...document.querySelectorAll('div')].find(e=>e.style.cssText.includes('border-left'));if(el)el.style.display='none';document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();});
await p.waitForTimeout(1000);await p.evaluate(()=>{const pl=window.gzl1.player;pl.yaw=-Math.PI/2;pl.pitch=0.02;});
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/street_packs.png'});
console.log(JSON.stringify({pos:await p.evaluate(()=>window.gzl1.player.position.toArray()),errs:errs.slice(0,3)}));await b.close();
