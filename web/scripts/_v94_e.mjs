
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const out=[];
for (const key of ["XMK","CJC","DSK"]) {
  await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station='+key,{waitUntil:'load',timeout:120000});
  await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
  await p.waitForTimeout(1500);
  await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
  const back = await p.evaluate(()=>window.gzl1.current.xmkBackAt?.toArray?.() ?? null);
  if (!back) { out.push({key, noHotspot:true}); continue; }
  await p.evaluate(({back})=>{const pl=window.gzl1.player; pl.teleport(back[0], back[2], 0, 0); pl.position.y=1.7;},{back});
  await p.waitForTimeout(900);
  const before = await p.evaluate(()=>({focus: window.gzl1.interactor.focused?.id ?? null, label: window.gzl1.interactor.focused?.label?.() ?? null, pos: window.gzl1.player.position.toArray().map(v=>+v.toFixed(1))}));
  await p.evaluate(()=>window.gzl1.interactor.activate());
  await p.waitForTimeout(800);
  const after = await p.evaluate(()=>({pos: window.gzl1.player.position.toArray().map(v=>+v.toFixed(1))}));
  out.push({key, before, after});
}
console.log(JSON.stringify(out));
await b.close();
