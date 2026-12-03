import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});const p=await b.newPage({viewport:{width:1000,height:600}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=CJC&start=street',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
const items=await p.evaluate(()=>[...window.gzl1.interactor.items.values()].filter(i=>String(i.id).startsWith('stall-')).map(i=>({id:i.id,p:i.position.toArray()})));console.log(JSON.stringify(items));
await p.evaluate((x,z)=>{window.gzl1.player.teleport(x-1,z+5,Math.atan2(1,-5),0.02);document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();},items[0].p[0],items[0].p[2]);
await p.waitForTimeout(900);await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/stall_CJC.png'});console.log('done',errs.slice(0,3));await b.close();
