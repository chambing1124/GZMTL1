
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=LSLY',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(2500);
const r = await p.evaluate(async ()=>{
  const res = await fetch('/models/lsly_park_core.glb');
  const buf = await res.arrayBuffer();
  const names=[]; window.gzl1.current.scene.traverse(o=>{ if(o.type==='Group'||o.type==='Mesh') names.push(o.name); });
  return { status: res.status, bytes: buf.byteLength, hasLSLY: names.filter(n=>n.startsWith('LSLY_')).slice(0,20), total: names.length };
});
console.log(JSON.stringify(r));
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
const o = await p.evaluate(()=>({ origin: window.gzl1.current.origin.toArray(), lm: window.gzl1.current.landmarkAt?.toArray?.() }));
await p.evaluate(({o})=>{ const pl=window.gzl1.player; pl.teleport(o.origin.x+4, o.origin.z-26, 0, 0); pl.position.y=1.7; },{o});
await p.waitForTimeout(1400);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/LSLY_street.png'});
console.log(JSON.stringify(o));
await b.close();
