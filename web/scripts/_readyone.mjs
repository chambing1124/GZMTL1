import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1000,height:600}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=xlworld&station=XL',{waitUntil:'load',timeout:60000});
try { await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:70000}); } catch {}
console.log(JSON.stringify({ready:await p.evaluate(()=>window.__gzl1Ready===true), scene:await p.evaluate(()=>window.gzl1?.current?.id), text:(await p.evaluate(()=>document.body.innerText)).slice(0,80), errs:errs.slice(0,2)}));
await b.close();
