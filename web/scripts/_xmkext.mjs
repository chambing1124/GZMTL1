import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1100,height:650}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=XMK',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
const start=await p.evaluate(()=>{const w=window.gzl1.current;const pl=window.gzl1.player;const x=w.origin.x+60,z=w.origin.z;pl.teleport(x,z,-Math.PI/2,0);pl.position.y=0.45;document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();return {x,z};});
await p.mouse.click(550,330);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();window.gzl1.input.keys.add('KeyW');});
for(let i=0;i<20;i++){await p.waitForTimeout(500);if(i%2===0)await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();});}
await p.evaluate(()=>window.gzl1.input.keys.delete('KeyW'));await p.waitForTimeout(300);
const pos=await p.evaluate(()=>window.gzl1.player.position.toArray());const text=await p.evaluate(()=>document.body.innerText);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/xmk_exit.png'});
console.log(JSON.stringify({start,pos,street:text.includes('真实街区'),errs:errs.slice(0,3)}));await b.close();
