import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1400,height:800}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=CJC',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();window.gzl1.input.keys.add('KeyW');});
const t0=Date.now(); let last=[];
while(Date.now()-t0<9000){await p.waitForTimeout(600); last=await p.evaluate(()=>window.gzl1.player.position.toArray());}
await p.evaluate(()=>window.gzl1.input.keys.delete('KeyW'));
await p.waitForTimeout(400);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/stationworld_street.png'});
console.log(JSON.stringify({id:await p.evaluate(()=>window.gzl1.current.id),pos:last,zone:(await p.evaluate(()=>document.body.innerText)).slice(0,80),errs:errs.slice(0,5)}));
await b.close();
