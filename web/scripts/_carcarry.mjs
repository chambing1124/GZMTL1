import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1100,height:650}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=ride&from=CJC&to=XMK',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:60000});
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();});
try{await p.getByText('跳到下一站').click({timeout:3000});}catch{}
let before='';for(let i=0;i<35;i++){await p.waitForTimeout(1000);const id=await p.evaluate(()=>window.gzl1.current?.id);if(id==='ride'){before=await p.evaluate(()=>window.gzl1.current.carGroup?.uuid||'');}if(id==='stationworld')break;}
const after=await p.evaluate(()=>window.gzl1.current.carGroup?.uuid||'');const pos=await p.evaluate(()=>window.gzl1.player.position.toArray());
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/car_carried.png'});
console.log(JSON.stringify({before,after,same:before&&before===after,pos,errs:errs.slice(0,3)}));await b.close();
