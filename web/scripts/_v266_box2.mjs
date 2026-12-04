
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1000,height:560}});
const logs=[]; p.on('console',m=>{ const t=m.text(); if(t.includes('站体范围')) logs.push(t.slice(0,70)); });
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=CJC&start=station',{waitUntil:'load',timeout:90000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:110000});
await p.waitForTimeout(2000);
const info = await p.evaluate(()=>{
  const c = window.gzl1.current, pl = window.gzl1.player, o = c.origin;
  const pts = [['platform', -72, 0], ['east24', 24, 0], ['farWest', -140, 0], ['mid', -72, 8]];
  const smp = {};
  for (const [k, dx, dz] of pts) smp[k] = +pl.heightAt(o.x + dx, o.z + dz).toFixed(2);
  return { box: c.stationBox, smp };
});
console.log(JSON.stringify(info), JSON.stringify(logs));
await b.close();
