
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const out=[];
for (const key of ["CJC","XMK","DSK"]) {
  const p=await b.newPage({viewport:{width:1280,height:720}});
  await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station='+key+'&start=street',{waitUntil:'load',timeout:120000});
  await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
  await p.waitForTimeout(3000);
  await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
  await p.waitForTimeout(600);
  const info = await p.evaluate(()=>({ o: window.gzl1.current.origin.toArray(), lm: window.gzl1.current.landmarkAt?.toArray?.() ?? null }));
  // 站在地标正前方 26m，平视
  await p.evaluate(({info})=>{ const t = info.lm ?? [info.o[0]+70, 0.2, info.o[2]-20]; window.gzl1.player.teleport(t[0], t[2] + 26, 0, 0.02); },{info});
  await p.waitForTimeout(2000);
  const focus = await p.evaluate(()=>window.gzl1.interactor.focused?.id ?? null);
  const pos = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(1)));
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/COOL_'+key+'.png'});
  out.push({key, focus, pos});
  await p.close();
}
console.log(JSON.stringify(out));
await b.close();
