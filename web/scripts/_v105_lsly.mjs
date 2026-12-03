
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=LSLY',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(2500);
const r = await p.evaluate(()=>{
  const o = window.gzl1.current;
  const pl = window.gzl1.player;
  const c = o.collision;
  const keys = Object.keys(c || {});
  const shape = {};
  for (const k of keys) shape[k] = Array.isArray(c[k]) ? 'array:' + c[k].length : typeof c[k];
  return { landmarkAt: o.landmarkAt?.toArray?.() ?? null, pos: [pl.position.x, pl.position.y, pl.position.z], keys, shape };
});
console.log(JSON.stringify(r).slice(0, 900));
await b.close();
