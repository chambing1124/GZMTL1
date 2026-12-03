
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const keys=process.argv.slice(2);
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const out=[];
for (const key of keys) {
  const p=await b.newPage({viewport:{width:1280,height:720}});
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  try {
    await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station='+key,{waitUntil:'load',timeout:90000});
    await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:150000});
    await p.waitForTimeout(1500);
    await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
    const o = await p.evaluate(()=>({id:window.gzl1.current?.id, ox:window.gzl1.current?.origin?.x, oz:window.gzl1.current?.origin?.z}));
    if (o.ox === undefined) { out.push({key, ...o, note:'no origin'}); await p.close(); continue; }
    const kx = o.ox + 90.5, kz = o.oz - 8.55;
    await p.evaluate(({kx,kx2,kz,oz})=>{const pl=window.gzl1.player; pl.teleport(kx-9.5, oz-1.2, -0.75, 0.04); pl.position.y=1.7;},{kx,kx2:kx-9.5,kz,oz:o.oz});
    await p.waitForTimeout(900);
    await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/SIXB_'+key+'.png'});
    out.push({key, id:o.id, has: await p.evaluate(()=>!!window.gzl1.current.scene.getObjectByName('metro-entrance'))});
  } catch(e) { out.push({key, error: String(e).slice(0,100)}); }
  await p.close();
}
console.log(JSON.stringify(out));
await b.close();
