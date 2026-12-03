import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:900,height:600}});const errs=[];p.on('pageerror',e=>errs.push(e.message));const out=[];
for (const k of ['DSK','TYXL','CJC']) {
  try { await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station='+k,{waitUntil:'load',timeout:60000}); await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000}); await p.waitForTimeout(500); out.push({k,ok:true,hud:(await p.evaluate(()=>document.body.innerText)).slice(0,60)}); } catch(e){out.push({k,ok:false,err:String(e).slice(0,80)});}
}
console.log(JSON.stringify({out,errs:errs.slice(0,5)})); await b.close();
