import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});const out=[];
for (const k of ['XL']) {
 const p=await b.newPage({viewport:{width:900,height:550}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
 try{await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station='+k,{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});await p.bringToFront();await p.mouse.click(450,280);
 await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();window.gzl1.input.keys.add('KeyW');});
 for(let i=0;i<100;i++){await p.bringToFront();await p.waitForTimeout(400);if(i%5===0)await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();});}
 await p.evaluate(()=>window.gzl1.input.keys.delete('KeyW'));await p.waitForTimeout(300);
 const pos=await p.evaluate(()=>window.gzl1.player.position.toArray());const text=await p.evaluate(()=>document.body.innerText);out.push({k,pos,street:text.includes('真实街区'),errs:errs.slice(0,2)});}catch(e){out.push({k,error:String(e).slice(0,80)});}await p.close();}
console.log(JSON.stringify(out));await b.close();
