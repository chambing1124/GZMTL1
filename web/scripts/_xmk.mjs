import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1280,height:720}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=XMK',{waitUntil:'load',timeout:60000});
try{await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});}catch{}
await p.waitForTimeout(1000);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/xmk_station.png'});
console.log(JSON.stringify({ready:await p.evaluate(()=>window.__gzl1Ready===true),id:await p.evaluate(()=>window.gzl1?.current?.id),text:(await p.evaluate(()=>document.body.innerText)).slice(0,100),errs:errs.slice(0,5)}));
await b.close();
