import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1000,height:600}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=XMK',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await p.bringToFront();await p.mouse.click(500,300);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();window.gzl1.input.keys.add('KeyW');});
for(let i=0;i<100;i++){await p.bringToFront();await p.waitForTimeout(400);if(i%5===0)await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();});}
await p.evaluate(()=>window.gzl1.input.keys.delete('KeyW'));await p.waitForTimeout(300);
const d=await p.evaluate(()=>({pos:window.gzl1.player.position.toArray(),text:document.body.innerText,vis:document.visibilityState}));
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/xmk_full.png'});
console.log(JSON.stringify({pos:d.pos,street:d.text.includes('真实街区'),vis:d.vis,errs:errs.slice(0,3)}));await b.close();
