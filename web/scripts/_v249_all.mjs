
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:800,height:480}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=CJC&start=street',{waitUntil:'load',timeout:90000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:110000});
await p.waitForTimeout(1000);
const info = await p.evaluate(()=>{
  const c = window.gzl1.current;
  const all = c.collision?.all;
  const arr = Array.isArray(all) ? all : (all && typeof all.length === 'number' ? Array.from(all) : []);
  let minX=1e9,maxX=-1e9,minZ=1e9,maxZ=-1e9;
  for (const s of arr) {
    const ax=s.ax??s[0], az=s.az??s[1], bx=s.bx??s[2], bz=s.bz??s[3];
    if ([ax,az,bx,bz].some(v=>typeof v!=='number')) continue;
    minX=Math.min(minX,ax,bx); maxX=Math.max(maxX,ax,bx);
    minZ=Math.min(minZ,az,bz); maxZ=Math.max(maxZ,az,bz);
  }
  return { n:arr.length, extents:[Math.round(minX),Math.round(maxX),Math.round(minZ),Math.round(maxZ)] };
});
console.log(JSON.stringify(info));
await b.close();
