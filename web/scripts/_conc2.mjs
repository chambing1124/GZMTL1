import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1280,height:720}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=concourse&station=DSK',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000}); await p.waitForTimeout(1200);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/conc_cartoon.png'});
console.log(JSON.stringify({errs:errs.slice(0,2)}));
await b.close();
