
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=CJC&start=station',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4000);
const res = await p.evaluate(()=>{
  const c = window.gzl1.current, pl = window.gzl1.player, o = c.origin;
  const pts = [];
  for (const dz of [-25,-12,0,12,25]) {
    const row = [];
    for (const dx of [-30,-12,-4,4,10,20,40]) row.push(+pl.heightAt(o.x+dx, o.z+dz).toFixed(2));
    pts.push([dz,row]);
  }
  return pts;
});
console.log(JSON.stringify(res));
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(1500);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/STATION_B.png'});
await b.close();
