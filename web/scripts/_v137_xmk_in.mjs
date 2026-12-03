
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=XMK&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3200);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(500);
const ic = await p.evaluate(()=>window.gzl1.current.gxInnerAt ?? null);
console.log('innerAt', JSON.stringify(ic));
if (ic) {
  await p.evaluate(({ic})=>{ window.gzl1.player.teleport(ic[0], ic[2] + 12, 0, 0.02); },{ic});
  await p.waitForTimeout(2000);
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/XMK_IN1.png'});
  await p.evaluate(({ic})=>{ window.gzl1.player.teleport(ic[0], ic[2] + 2, 0, 0.02); },{ic});
  await p.waitForTimeout(1600);
  const pos = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(1)));
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/XMK_IN2.png'});
  console.log(JSON.stringify({pos}));
}
await b.close();
