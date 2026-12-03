import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1000,height:600}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
for (const url of ['http://localhost:5173/?lang=zh','http://localhost:5173/?lang=zh&scene=world&station=CJC','http://localhost:5173/?lang=zh&scene=xlworld&station=XL']) {
  await p.goto(url,{waitUntil:'load',timeout:60000});
  try { await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:90000}); } catch {}
  console.log(url, 'ready', await p.evaluate(()=>window.__gzl1Ready===true), 'scene', await p.evaluate(()=>window.gzl1?.current?.id));
}
console.log('errors', errs.slice(0,3));
await b.close();
