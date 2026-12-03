import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:800,height:450}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=city&station=CJC&exit=C',{waitUntil:'domcontentloaded',timeout:60000});
await p.waitForTimeout(8000);
console.log(JSON.stringify({ready:await p.evaluate(()=>!!window.__gzl1Ready), errs:errs.slice(0,3), text:(await p.evaluate(()=>document.body.innerText)).slice(0,120)}));
await b.close();
