
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const keys=process.argv.slice(2);
const out=[];
for (const key of keys) {
  const p=await b.newPage({viewport:{width:1280,height:720}});
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  try {
    await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station='+key,{waitUntil:'load',timeout:90000});
    await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:150000});
    await p.waitForTimeout(1500);
    await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
    const o = await p.evaluate(()=>({ox:window.gzl1.current.origin.x, oz:window.gzl1.current.origin.z}));
    await p.evaluate(({ox,oz})=>{const pl=window.gzl1.player; pl.teleport(ox+70+20.5, oz-6.0, -0.6, 0.03); pl.position.y=1.7;},{ox:o.ox,oz:o.oz});
    await p.waitForTimeout(900);
    await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/SIX_'+key+'.png'});
    const info = await p.evaluate(()=>({ has: !!window.gzl1.current.scene.getObjectByName('metro-entrance'), focus: window.gzl1.interactor.focused?.id ?? null, label: window.gzl1.interactor.focused?.label?.() ?? null }));
    out.push({key, ...info, errs: errs.slice(0,2)});
  } catch(e) { out.push({key, error: String(e).slice(0,120)}); }
  await p.close();
}
console.log(JSON.stringify(out));
await b.close();
