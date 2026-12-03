
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:900,height:520}});
const res=[];
for (const st of ['CJC','TYXL','XL']) {
  await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station='+st+'&start=street',{waitUntil:'load',timeout:120000});
  await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:150000});
  await p.waitForTimeout(1500);
  await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
  await p.waitForTimeout(300);
  const o = await p.evaluate(()=>{ const c=window.gzl1.current; return {x:c.origin.x, z:c.origin.z}; });
  await p.evaluate(({o})=>{ window.gzl1.player.teleport(o.x + 200, o.z, -Math.PI/2, 0); },{o});
  await p.waitForTimeout(400);
  await p.keyboard.down('KeyW'); await p.waitForTimeout(1400); await p.keyboard.up('KeyW');
  await p.waitForTimeout(200);
  const x2 = await p.evaluate(()=>+window.gzl1.player.position.x.toFixed(1));
  await p.evaluate(({o})=>{ window.gzl1.player.teleport(o.x, o.z - 250, Math.PI, 0); },{o});
  await p.waitForTimeout(400);
  await p.keyboard.down('KeyW'); await p.waitForTimeout(1400); await p.keyboard.up('KeyW');
  await p.waitForTimeout(200);
  const z2 = await p.evaluate(()=>+window.gzl1.player.position.z.toFixed(1));
  res.push({ st, ox:+o.x.toFixed(0), oz:+o.z.toFixed(0), xAt:+x2.toFixed(0), zAt:+z2.toFixed(0) });
}
console.log(JSON.stringify(res));
await b.close();
