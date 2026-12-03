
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
const hit = await p.evaluate(()=>{
  const c = window.gzl1.current; const cam = window.gzl1.player.camera;
  const R = new (Object.getPrototypeOf(cam).constructor === Object ? Object : Object)();
  // Raycaster via three from a mesh's constructor is not available; use camera rays manually:
  const THREE_R = (window.__THREE__) || null;
  return { hasThree: !!THREE_R, cam: cam.position.toArray().map(v=>+v.toFixed(1)) };
});
console.log(JSON.stringify(hit));
await b.close();
