import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1400,height:800}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh',{waitUntil:'load',timeout:60000}); await p.waitForTimeout(1800);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/title_worlds.png'});
console.log(JSON.stringify({text:(await p.evaluate(()=>document.body.innerText)).slice(0,300),errs:errs.slice(0,3)}));
await b.close();
