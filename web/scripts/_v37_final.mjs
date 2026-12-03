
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
await shot('M1_gate_view', 127.8, -53.0, 0.85);      // 站在山门前朝西看
await shot('M2_door', 121.8, -52.6, 0);               // 正对进站口
const focus = await p.evaluate(()=>window.gzl1.interactor.focused?.id ?? null);
const label = await p.evaluate(()=>window.gzl1.interactor.focused?.label?.() ?? null);
const y = await p.evaluate(()=>+window.gzl1.player.position.y.toFixed(2));
console.log(JSON.stringify({focus,label,y,errs:errs.slice(0,3)}));
await b.close();
