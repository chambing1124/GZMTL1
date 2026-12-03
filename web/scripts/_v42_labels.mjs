
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const keys=process.argv.slice(2);
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const out=[];
for (const key of keys) {
  const p=await b.newPage({viewport:{width:1280,height:720}});
  await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station='+key,{waitUntil:'load',timeout:90000});
  await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:150000});
  await p.waitForTimeout(1500);
  await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
  const o = await p.evaluate(()=>({ox:window.gzl1.current.origin.x, oz:window.gzl1.current.origin.z}));
  const kx = o.ox + 90.5, kz = o.oz - 8.55;
  await p.evaluate(({kx,kz})=>{const pl=window.gzl1.player; pl.teleport(kx, kz + 1.0, 0, 0.02); pl.position.y=1.7;},{kx,kz});
  await p.waitForTimeout(1000);
  out.push({key, ...(await p.evaluate(()=>({focus:window.gzl1.interactor.focused?.id ?? null, label:window.gzl1.interactor.focused?.label?.() ?? null, y:+window.gzl1.player.position.y.toFixed(2)})))});
  await p.close();
}
console.log(JSON.stringify(out));
await b.close();
