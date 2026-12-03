
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const logs=[]; p.on('console',m=>{ const t=m.text(); if(t.includes('gx-door')) logs.push(t.slice(0,200)); });
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=XMK&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3200);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(600);
const st = await p.evaluate(()=>({ doorAt: window.gzl1.current.gxDoorAt ?? null, hasDoors: !!window.gzl1.current.gxDoors, innerAt: window.gzl1.current.gxInnerAt ?? null }));
console.log(JSON.stringify({st, logs}));
if (st.hasDoors) {
  const da = st.doorAt;
  await p.evaluate(({da})=>{ window.gzl1.player.teleport(da[0], da[2] + 9, 0, 0.02); },{da});
  await p.waitForTimeout(2000);
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/GXE1.png'});
  const f1 = await p.evaluate(()=>window.gzl1.interactor.focused?.id ?? null);
  await p.evaluate(()=>window.gzl1.interactor.activate());
  await p.waitForTimeout(1600);
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/GXE2.png'});
  await p.keyboard.down('w'); await p.waitForTimeout(2400); await p.keyboard.up('w');
  await p.waitForTimeout(700);
  const pos = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(1)));
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/GXE3.png'});
  console.log(JSON.stringify({f1, pos}));
}
await b.close();
