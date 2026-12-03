
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const logs=[]; p.on('console',m=>{ const t=m.text(); if(t.includes('station')) logs.push(t.slice(0,60)); });
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=CJC&start=station',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4500);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(800);
// 走到扶梯口附近，俯视
const pos = await p.evaluate(()=>{
  const c = window.gzl1.current;
  let esc = null;
  c.scene.traverse((o)=>{ if(!esc && /SM_Escalator_Down_1$/i.test(o.name)) esc = o; });
  if (!esc) return null;
  const v = new (esc.position.constructor)(); esc.getWorldPosition(v);
  return { x: +v.x.toFixed(1), z: +v.z.toFixed(1), y: +v.y.toFixed(1) };
});
console.log('esc pos:', JSON.stringify(pos), JSON.stringify(logs));
if (pos) {
  await p.evaluate(({pos})=>{ window.gzl1.player.teleport(pos.x + 9, pos.z + 9, Math.PI * 0.75, 0.35); },{pos});
  await p.waitForTimeout(1800);
}
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/ESC_SLAB.png'});
await b.close();
