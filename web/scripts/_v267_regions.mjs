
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
  const pts = [['platform(x-72)', -72, 0], ['hall(x+24)', 24, 0], ['hall(x+40)', 40, 0], ['ramp(x-50)', -50, 0], ['street(x+80)', 80, 0]];
  const smp = {};
  for (const [k, dx, dz] of pts) smp[k] = +pl.heightAt(o.x + dx, o.z + dz).toFixed(2);
  return { box: c.stationBox, smp };
});
console.log(JSON.stringify(info), JSON.stringify(logs));
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.evaluate(()=>{ const c=window.gzl1.current; window.gzl1.player.teleport(c.origin.x + 24, 0.5, c.origin.z + 2, 0.0); });
await p.waitForTimeout(1400);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/HALL_OK.png'});
await b.close();
