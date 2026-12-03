
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=XMK',{waitUntil:'load',timeout:90000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(1500);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
const info = await p.evaluate(()=>({ back: window.gzl1.current.xmkBackAt?.toArray?.(), pads: window.gzl1.current.xmkPads?.length }));
const shot = async (n,x,z,yaw,pitch=0.03,y=1.7) => {
  await p.evaluate(({x,z,yaw,pitch,y})=>{const pl=window.gzl1.player; pl.teleport(x,z,yaw,pitch); pl.position.y=y;},{x,z,yaw,pitch,y});
  await p.waitForTimeout(900);
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/'+n+'.png'});
};
await shot('Z1_gate', info.back[0], info.back[2]-2.0, 0, 0.12);
await shot('Z2_street', 105, -47.3, -1.15);
await shot('Z3_wide', 90, -44, -0.9);
console.log(JSON.stringify({info, errs:errs.slice(0,3)}));
await b.close();
