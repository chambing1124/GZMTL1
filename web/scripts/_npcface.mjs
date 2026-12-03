import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1100,height:650}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=CJC',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
const npc=await p.evaluate(()=>{const c=window.gzl1.current.people?.[0];return c?{pos:c.position.toArray(),act:c.activity}:null;});
if(npc){await p.evaluate(([x,z])=>{const pl=window.gzl1.player;pl.teleport(x,z-2.2,Math.PI,0);pl.position.y=0.45;document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();},[npc.pos[0],npc.pos[2]]);}
await p.waitForTimeout(800);await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/npc_face.png'});
console.log(JSON.stringify({npc,errs:errs.slice(0,3)}));await b.close();
