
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
  const seg = o.collision?.segments ?? [];
  const bad = seg.filter(s=>[s.ax,s.az,s.bx,s.bz].some(v=>!Number.isFinite(v))).slice(0,3);
  const boxes = o.collision?.boxes ?? [];
  const badBox = boxes.filter(s=>Object.values(s).some(v=>typeof v==='number' && !Number.isFinite(v))).slice(0,3);
  return {
    landmarkAt: o.landmarkAt?.toArray?.() ?? null,
    playerPos: [pl.position.x, pl.position.y, pl.position.z],
    segCount: seg.length, badSeg: bad, boxCount: boxes.length, badBox
  };
});
console.log(JSON.stringify(r));
await b.close();
