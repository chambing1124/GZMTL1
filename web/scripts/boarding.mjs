import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1280,height:720}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=world&station=CJC',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000}); await p.waitForTimeout(700);
await p.evaluate(()=>{window.gzl1.engine.start();window.gzl1.player.enabled=true;const el=document.querySelector('.paused');if(el)el.style.display='none';window.gzl1.player.teleport(0,-18,0,0);window.gzl1.input.keys.add('KeyW');});
const track=[];for(let i=0;i<13;i++){await p.waitForTimeout(600);track.push(await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(2))));}
const end=track[track.length-1];
const ok=end[2]<-22 && Math.abs(end[1]+10)<0.2;
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/boarding_walk.png'});
console.log(JSON.stringify({ok,end,id:await p.evaluate(()=>window.gzl1.current.id),track,errs:errs.slice(0,3)}));
if(!ok) process.exit(1);
await b.close();
