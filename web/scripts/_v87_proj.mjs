
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=XMK',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(1800);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.evaluate(()=>{const pl=window.gzl1.player; pl.teleport(118,-50.5,1.35,0.02); pl.position.y=1.7;});
await p.waitForTimeout(1200);
const out = await p.evaluate(()=>{
  const c = window.gzl1.current; const cam = window.gzl1.player.camera;
  const V = c.origin.constructor; const target = {x:-0.24, y:0.01};
  const res = [];
  c.scene.traverse(o=>{
    if(!o.isMesh||!o.geometry) return; o.updateWorldMatrix(true,false);
    const p = o.getWorldPosition(new V());
    const dist = p.distanceTo(cam.position);
    if (dist < 30 || dist > 220) return;
    const q = p.clone().project(cam);
    const d2 = Math.hypot(q.x - target.x, q.y - target.y);
    if (d2 > 0.06) return;
    const m = o.material;
    res.push({d2:+d2.toFixed(3), dist:+dist.toFixed(0), n:o.name||'', col:m&&m.color?'#'+m.color.getHexString():'', pos:[+p.x.toFixed(0),+p.y.toFixed(1),+p.z.toFixed(0)], geo:o.geometry.type});
  });
  return res.sort((a,b)=>a.d2-b.d2).slice(0,8);
});
console.log(JSON.stringify(out));
await b.close();
