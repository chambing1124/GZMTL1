import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1400,height:800}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error') errs.push(m.text());});
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=CJC',{waitUntil:'load',timeout:60000});
try{await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});}catch(e){console.log('timeout');}
await p.waitForTimeout(1200);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/stationworld.png'});
console.log(JSON.stringify({ready:await p.evaluate(()=>window.__gzl1Ready===true), scene:await p.evaluate(()=>window.gzl1?.current?.id), pos:await p.evaluate(()=>window.gzl1?.player?.position?.toArray?.()), text:(await p.evaluate(()=>document.body.innerText)).slice(0,120), errs:errs.slice(0,8)}));
await b.close();
