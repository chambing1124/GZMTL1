import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
for (const v of ['before','after']) {
 const p=await b.newPage({viewport:{width:1280,height:720}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('http://localhost:5173/?lang=zh&scene=streetsample&variant='+v+'&lighting=dusk',{waitUntil:'load',timeout:60000});
 try{await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});}catch{}
 await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();});
 await p.waitForTimeout(1200);await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();});
 await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/street_sample_'+v+'.png'});
 console.log(JSON.stringify({v,errs:errs.slice(0,3),id:await p.evaluate(()=>window.gzl1.current?.id)}));await p.close();
}
await b.close();
