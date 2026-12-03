import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});const p=await b.newPage({viewport:{width:1100,height:650}});
await p.goto('http://localhost:5173/?lang=zh&scene=platform&station=XL',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
console.log(JSON.stringify({id:await p.evaluate(()=>window.gzl1.current?.id),text:(await p.evaluate(()=>document.body.innerText)).slice(0,80)}));await b.close();
