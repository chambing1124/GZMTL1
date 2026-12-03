import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});const p=await b.newPage({viewport:{width:800,height:500}});
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=XL&start=street',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
const d=await p.evaluate(()=>{const c=window.gzl1.player.collision;return c.segments().filter(s=>Math.max(s.ax,s.bx)>168&&Math.min(s.ax,s.bx)<180&&Math.max(s.az,s.bz)>74&&Math.min(s.az,s.bz)<82).slice(0,30);});
console.log(JSON.stringify(d));await b.close();
