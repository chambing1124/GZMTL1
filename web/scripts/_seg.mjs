import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:800,height:500}});
await p.goto('http://localhost:5173/?lang=zh&scene=world&station=CJC',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000}); await p.waitForTimeout(700);
const s=await p.evaluate(()=>window.gzl1.player.collision.segments().filter(q=>Math.min(q.az,q.bz)<-22 && Math.max(q.az,q.bz)>-24).map(q=>[q.ax,q.az,q.bx,q.bz]));
console.log(JSON.stringify(s));
await b.close();
