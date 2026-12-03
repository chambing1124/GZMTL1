
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const steps=[];
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=TYXL&start=street',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4500);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(600);
const snap = async (label) => {
  const s = await p.evaluate(()=>({
    zone: window.gzl1.current.zone,
    pos: window.gzl1.player.position.toArray().map(v=>+v.toFixed(1)),
    focus: window.gzl1.interactor.focused?.id ?? null,
    label: window.gzl1.interactor.focused?.label?.() ?? null,
  }));
  steps.push([label, s.zone, s.pos, s.focus, s.label]);
  return s;
};
await snap('起始：街区');
// 走到地铁口（TYXL 的地铁亭在 tianhe 北侧 82m）
const th = await p.evaluate(()=>window.gzl1.current.tianhe ? {x:window.gzl1.current.tianhe.x, z:window.gzl1.current.tianhe.z} : null);
if (th) {
  await p.evaluate(({th})=>{ window.gzl1.player.teleport(th.x, th.z + 86, 0, 0.0); },{th});
  await p.waitForTimeout(1500);
  await snap('到地铁口');
  await p.evaluate(()=>window.gzl1.interactor.activate());
  await p.waitForTimeout(2500);
  await snap('按 E 进站后');
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/CHAIN_STATION.png'});
}
console.log(JSON.stringify(steps));
await b.close();
