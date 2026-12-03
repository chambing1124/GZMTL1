import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:800,height:500}});
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=CJC',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
const d=await p.evaluate(()=>({bounds:window.gzl1.player.bounds,pos:window.gzl1.player.position.toArray(),col:window.gzl1.player.collision?.size,radius:window.gzl1.player.opts.radius,walk:window.gzl1.player.opts.walkSpeed,paused:document.querySelector('.paused')?.className}));
console.log(JSON.stringify(d));
await b.close();
