
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=XMK',{waitUntil:'load',timeout:90000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(1200);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
const shot = async (n,x,z,yaw,pitch=0.02,y=1.7) => {
  await p.evaluate(({x,z,yaw,pitch,y})=>{const pl=window.gzl1.player; pl.teleport(x,z,yaw,pitch); pl.position.y=y;},{x,z,yaw,pitch,y});
  await p.waitForTimeout(900);
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/'+n+'.png'});
};
await shot('K1_front', 112.8, -49.5, 0);
await shot('K2_oblique', 104, -50.5, -0.9);
await shot('K3_side', 120, -50.0, 0.9);
await shot('K4_far', 127.8, -50.0, 0.55);
const has = await p.evaluate(()=>!!window.gzl1.current.scene.getObjectByName('metro-entrance'));
console.log(JSON.stringify({has, errs:errs.slice(0,3)}));
await b.close();
