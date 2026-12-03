import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1200,height:700}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=ride&from=XL&to=CJC',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:60000});
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();});
try{await p.getByText('跳到下一站').click({timeout:3000});}catch{}
for(let i=0;i<32;i++){await p.waitForTimeout(1200); if(await p.evaluate(()=>window.gzl1.current?.id==='stationworld')) break;}
const spawn=await p.evaluate(()=>window.gzl1.player.position.toArray());
await p.evaluate(()=>window.gzl1.input.keys.add('KeyW'));
for(let i=0;i<55;i++) await p.waitForTimeout(600);
await p.evaluate(()=>window.gzl1.input.keys.delete('KeyW')); await p.waitForTimeout(300);
const end=await p.evaluate(()=>window.gzl1.player.position.toArray()); const text=await p.evaluate(()=>document.body.innerText); const street=text.includes('真实街区'); const id=await p.evaluate(()=>window.gzl1.current.id);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/sw_ridewalk.png'});
console.log(JSON.stringify({ok:id==='stationworld'&&street&&end[0]>spawn[0],id,spawn,end,street,errs:errs.slice(0,4)}));
await b.close();
