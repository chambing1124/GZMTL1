import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1280,height:720}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=xlworld&station=XL',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000}); await p.waitForTimeout(700);
const shots=[];
for (const [name,z] of [['06_platform',-18],['08_concourse',4],['10_ramp',11],['12_top',15],['14_street',18]]) {
  await p.evaluate((zz)=>{const pl=window.gzl1.player; pl.position.y=pl.heightAt(0,zz); pl.teleport(0,zz,Math.PI,0);},z);
  await p.waitForTimeout(450);
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/xl_'+name+'.png'});
  shots.push({name,z,pos:await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(2)))});
}
await p.evaluate(()=>{window.gzl1.player.teleport(0,-18,Math.PI,0);window.gzl1.engine.start();window.gzl1.player.enabled=true;const el=document.querySelector('.paused');if(el)el.style.display='none';window.gzl1.input.keys.add('KeyW');});
await p.waitForTimeout(18000);
const end=await p.evaluate(()=>({pos:window.gzl1.player.position.toArray().map(v=>+v.toFixed(2)),id:window.gzl1.current.id,loc:window.gzl1.ui.location}));
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/xl_15_street_walk.png'});
const ok=end.id==='xlworld' && end.pos[2]>16;
console.log(JSON.stringify({ok,shots,end,errs:errs.slice(0,3)}));
if(!ok) process.exit(1);
await b.close();
