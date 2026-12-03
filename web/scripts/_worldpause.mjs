import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:800,height:500}});
await p.goto('http://localhost:5173/?lang=zh&scene=world&station=CJC',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000}); await p.waitForTimeout(600);
console.log(JSON.stringify(await p.evaluate(()=>({keys:Object.keys(window.gzl1), pause:document.querySelector('.paused')?.outerHTML?.slice(0,300), canvas:!!document.querySelector('canvas')}))));
await b.close();
