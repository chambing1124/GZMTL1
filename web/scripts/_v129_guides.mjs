
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const out=[];
for (const key of ["CJC","XMK","DSK"]) {
  const p=await b.newPage({viewport:{width:1280,height:720}});
  await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station='+key+'&start=street',{waitUntil:'load',timeout:120000});
  await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
  await p.waitForTimeout(2500);
  await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
  const lm = await p.evaluate(()=>window.gzl1.current.landmarkAt?.toArray?.() ?? null);
  if (lm) {
    await p.evaluate(({lm})=>{ window.gzl1.player.teleport(lm.x + 6, lm.z + 10, -0.6, 0.02); },{lm});
    await p.waitForTimeout(1600);
    const f = await p.evaluate(()=>window.gzl1.interactor.focused?.id ?? null);
    await p.evaluate(()=>window.gzl1.interactor.activate());
    await p.waitForTimeout(700);
    out.push({key, focus:f});
    await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/GUIDE_'+key+'.png'});
  } else out.push({key, focus:'no landmark'});
  await p.close();
}
console.log(JSON.stringify(out));
await b.close();
