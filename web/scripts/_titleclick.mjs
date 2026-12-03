import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1000,height:600}});
await p.goto('http://localhost:5173/?lang=zh',{waitUntil:'load',timeout:60000}); await p.waitForTimeout(1200);
await p.getByText('连续世界 · 西塱').click();
try{await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:70000});}catch{}
console.log(JSON.stringify({scene:await p.evaluate(()=>window.gzl1?.current?.id), ready:await p.evaluate(()=>window.__gzl1Ready===true), url:p.url()}));
await b.close();
