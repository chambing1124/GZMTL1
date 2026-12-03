import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1000,height:600}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=CJC',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
const before=await p.evaluate(()=>window.gzl1.current.carGroup?.uuid||'');
await p.evaluate(()=>{const it=[...window.gzl1.interactor.items.values()].find(i=>i.id==='depart'); if(it) it.onActivate();});
let text='';for(let i=0;i<40;i++){await p.waitForTimeout(1000);text=await p.evaluate(()=>document.body.innerText);const id=await p.evaluate(()=>window.gzl1.current?.id);if(id==='stationworld'&&text.includes('西门口'))break;if(id==='ride')break;}
const after=await p.evaluate(()=>window.gzl1.current?.carGroup?.uuid||'');const id=await p.evaluate(()=>window.gzl1.current?.id);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/depart_xmk.png'});
console.log(JSON.stringify({before,after,same:before&&before===after,id,text:text.slice(0,80),errs:errs.slice(0,3)}));await b.close();
