
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=CJC&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(500);
const halls = await p.evaluate(()=>(window.gzl1.current.cjcHalls ?? []));
console.log('halls', JSON.stringify(halls));
if (halls.length) {
  const h = halls[1];
  await p.evaluate(({h})=>{ window.gzl1.player.teleport(h.x, h.z + 9, 0, 0.02); },{h});
  await p.waitForTimeout(2000);
  const pos = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(1)));
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/CJC_IN1.png'});
  await p.evaluate(({h})=>{ window.gzl1.player.teleport(h.x, h.z, 0, 0.02); },{h});
  await p.waitForTimeout(1600);
  const pos2 = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(1)));
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/CJC_IN2.png'});
  console.log(JSON.stringify({pos, pos2}));
}
await b.close();
