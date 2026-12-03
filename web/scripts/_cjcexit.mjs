import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1400,height:800}});
await p.goto('http://localhost:5173/?lang=zh&scene=world&station=CJC',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000}); await p.waitForTimeout(800);
await p.evaluate(()=>{window.gzl1.player.teleport(0,15,Math.PI,0);window.gzl1.player.position.y=-0.65;}); await p.waitForTimeout(500);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/cjc_exit_new.png'});
console.log('ok'); await b.close();
