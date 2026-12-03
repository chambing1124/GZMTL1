import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:800,height:500}});
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=XMK',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
const d=await p.evaluate(()=>{const pl=window.gzl1.player;return {pos:pl.position.toArray(),bounds:pl.bounds,segs:pl.collision.segments().filter(s=>Math.abs(s.az+47.3)<3||Math.abs(s.bz+47.3)<3).slice(0,30)};});
console.log(JSON.stringify(d));
await b.close();
