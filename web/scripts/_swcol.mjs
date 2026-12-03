import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:800,height:500}});
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=CJC',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
const segs=await p.evaluate(()=>{const c=window.gzl1.player.collision;return c.segments().filter(s=>s.ax<-100&&s.bx<-100&&Math.abs(s.az-15)<5).slice(0,20);});
console.log(JSON.stringify(segs));
await b.close();
