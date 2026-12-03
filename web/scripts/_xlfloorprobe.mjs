import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});const p=await b.newPage({viewport:{width:900,height:600}});
await p.goto('http://localhost:5173/?lang=zh&scene=platform&station=XL',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
const d=await p.evaluate(()=>{const w=window.gzl1.current;return {floor:w.mergedFloor?.length, vis:w.mergedFloor?.map(m=>m.visible).slice(0,10), y:w.ctx.player.position.y};});
console.log(JSON.stringify(d));await b.close();
