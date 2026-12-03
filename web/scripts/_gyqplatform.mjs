import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:800,height:500}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=platform&station=GYQ&arrival=train',{waitUntil:'load',timeout:60000});
let ready=false;try{await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:60000});ready=true;}catch{}
console.log(JSON.stringify({ready,id:await p.evaluate(()=>window.gzl1.current?.id),text:(await p.evaluate(()=>document.body.innerText)).slice(0,100),errs:errs.slice(0,5)}));await b.close();
