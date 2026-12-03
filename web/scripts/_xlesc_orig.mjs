import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});const p=await b.newPage({viewport:{width:1200,height:700}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=platform&station=XL',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await p.evaluate(()=>{const pl=window.gzl1.player;pl.position.set(-6.2,0.05,1.45);pl.yaw=-Math.PI/2;pl.pitch=0;document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();});
for(const [i,wait] of [[1,1200],[2,1200],[3,1200],[4,1200],[5,1400],[6,1400],[7,1400],[8,1400],[9,1400]]){await p.waitForTimeout(wait);await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();});await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/xl_esc_'+i+'.png'});console.log(i,await p.evaluate(()=>({id:window.gzl1.current?.id,pos:window.gzl1.player.position.toArray()})));}
console.log(JSON.stringify({errs:errs.slice(0,5)}));await b.close();
