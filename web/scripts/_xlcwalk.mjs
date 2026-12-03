import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});const p=await b.newPage({viewport:{width:1000,height:600}});
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=XL&start=street',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await p.mouse.click(500,300);await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();window.gzl1.input.keys.add('KeyW');});
for(let i=0;i<20;i++){await p.waitForTimeout(300);if(i%2===0)await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();});}
await p.evaluate(()=>window.gzl1.input.keys.delete('KeyW'));console.log(JSON.stringify({pos:await p.evaluate(()=>window.gzl1.player.position.toArray())}));await b.close();
