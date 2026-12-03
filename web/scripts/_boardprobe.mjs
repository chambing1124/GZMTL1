import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1000,height:600}});
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=CJC',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
const d=await p.evaluate(()=>{const els=[...document.querySelectorAll('div')].filter(e=>e.style.cssText.includes('border-left'));return els.map(e=>({text:e.innerText,html:e.innerHTML.slice(0,120),style:e.style.cssText.slice(0,200),rect:e.getBoundingClientRect().toJSON()}));});
console.log(JSON.stringify(d));await b.close();
