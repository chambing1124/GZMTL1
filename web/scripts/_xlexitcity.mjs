import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});const p=await b.newPage({viewport:{width:1200,height:700}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=platform&station=XL',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
const ids=await p.evaluate(()=>[...window.gzl1.interactor.items.values()].filter(i=>String(i.id).startsWith('exit')).map(i=>i.id));console.log('ids',JSON.stringify(ids));
await p.evaluate(()=>{const it=[...window.gzl1.interactor.items.values()].find(i=>String(i.id).startsWith('exit'));if(it)it.onActivate();});
try{await p.waitForFunction(()=>window.gzl1.current?.id==='stationworld',null,{timeout:30000});}catch{}
await p.waitForTimeout(1200);await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/xl_exit_city.png'});
console.log(JSON.stringify({id:await p.evaluate(()=>window.gzl1.current?.id),errs:errs.slice(0,3)}));await b.close();
