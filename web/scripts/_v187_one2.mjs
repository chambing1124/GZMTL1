
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=TYXL&start=street',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4500);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(600);
// 统计场景里仍可见的、名字含 tianhuan 的对象
const still = await p.evaluate(()=>{
  const out=[]; window.gzl1.current.scene.traverse((o)=>{ if(o.isMesh && o.visible && /tianhuan|dome/i.test(o.name)) out.push(o.name); });
  return out.slice(0,8);
});
const th = await p.evaluate(()=>window.gzl1.current.tianhe ? {x:window.gzl1.current.tianhe.x, z:window.gzl1.current.tianhe.z} : null);
await p.evaluate(({th})=>{ window.gzl1.player.teleport(th.x - 4, th.z - 95, Math.PI, 0.08); },{th});
await p.waitForTimeout(2400);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/TYXL_ONE2.png'});
console.log('still visible dome-ish:', JSON.stringify(still));
await b.close();
