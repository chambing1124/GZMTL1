
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const keys=process.argv.slice(2);
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const out=[];
for (const key of keys) {
  const p=await b.newPage({viewport:{width:1280,height:720}});
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  try {
    await p.goto('http://127.0.0.1:5178/?lang=zh&scene=platform&station='+key+'&arrival=escalator',{waitUntil:'load',timeout:120000});
    await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
    await p.waitForTimeout(1500);
    await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
    await p.evaluate(()=>{const pl=window.gzl1.player; pl.teleport(5.0,1.4,-Math.PI/2,0.12); pl.position.y=0.05;});
    await p.waitForTimeout(3200);
    const st = await p.evaluate(()=>({id:window.gzl1.current?.id, y:+window.gzl1.player.position.y.toFixed(2), merged: !!window.gzl1.current?.mergedConcourse}));
    const fps = await p.evaluate(()=>new Promise(r=>{let n=0;const t0=performance.now();const tick=()=>{n++; if(performance.now()-t0<1200) requestAnimationFrame(tick); else r(Math.round(n/((performance.now()-t0)/1000)));}; requestAnimationFrame(tick);}));
    await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/MERGED_'+key+'.png'});
    out.push({key, ...st, fps, errs: errs.slice(0,2)});
  } catch(e) { out.push({key, error: String(e).slice(0,120)}); }
  await p.close();
}
console.log(JSON.stringify(out));
await b.close();
