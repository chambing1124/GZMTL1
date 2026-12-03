
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=TYXL&start=station',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4000);
const info = await p.evaluate(()=>{
  const c = window.gzl1.current;
  const t = c.carTemplate;
  if (!t) return { none: true };
  const mats = new Set(), meshes = [];
  t.traverse((o)=>{ if(o.isMesh){ const arr = Array.isArray(o.material)?o.material:[o.material]; for(const m of arr) mats.add(m?.name ?? '?'); meshes.push(o.name); } });
  return { mats: [...mats].slice(0,20), meshes: meshes.slice(0,14), count: meshes.length };
});
console.log(JSON.stringify(info));
await b.close();
