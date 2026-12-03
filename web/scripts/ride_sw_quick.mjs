import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1200,height:700}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=ride&from=XL&to=CJC',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:60000});
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();});
try{await p.getByText('跳到下一站').click({timeout:3000});}catch{}
let id=''; for(let i=0;i<32;i++){await p.waitForTimeout(1500); id=await p.evaluate(()=>window.gzl1.current?.id||''); if(id==='stationworld') break;}
console.log(JSON.stringify({id,text:(await p.evaluate(()=>document.body.innerText)).slice(0,80),errs:errs.slice(0,4)}));
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/sw_arrive.png'});
await b.close();
