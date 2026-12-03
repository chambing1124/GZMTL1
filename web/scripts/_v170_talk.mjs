
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=DSK&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(400);
const A = await p.evaluate(()=>window.gzl1.current.yanglouA);
await p.evaluate(({A})=>{ window.gzl1.player.teleport(A.x, A.z + 8.5, 0, 0.02); },{A});
await p.waitForTimeout(900);
const texts = [];
for (let i=0;i<2;i++){
  await p.evaluate(()=>window.gzl1.interactor.activate());
  await p.waitForTimeout(500);
  const t = await p.evaluate(()=>document.querySelector('.toast, .ds-toast')?.textContent ?? '');
  texts.push((t||'').slice(0,40));
}
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/YL_TALK.png'});
// B 楼正面（z≈42 朝 +Z）
await p.evaluate(()=>{ window.gzl1.player.teleport(139.3, 42.5, Math.PI, 0.10); });
await p.waitForTimeout(1600);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/YL_B_GABLE.png'});
console.log(JSON.stringify({texts}));
await b.close();
