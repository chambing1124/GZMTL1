import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1200,height:700}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=ride&from=XL&to=CJC',{waitUntil:'load',timeout:60000});
try{await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:60000});}catch{}
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();});
let id='';
for(let i=0;i<40;i++){await p.waitForTimeout(3000); id=await p.evaluate(()=>window.gzl1.current?.id||''); if(id==='stationworld'||id==='platform') break;}
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/ride_arrival.png'});
console.log(JSON.stringify({id, text:(await p.evaluate(()=>document.body.innerText)).slice(0,100), errs:errs.slice(0,5)}));
await b.close();
