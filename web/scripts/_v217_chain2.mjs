
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const steps=[];
const snap = async (label) => {
  const s = await p.evaluate(()=>({zone: window.gzl1.current.zone, y:+window.gzl1.player.position.y.toFixed(2)}));
  steps.push([label, s.zone, s.y]);
  return s;
};
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=TYXL&start=street',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4500);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(600);
await snap('1 街区');
const idsStreet = await p.evaluate(()=>window.gzl1.interactor.list().map(i=>i.id));
// 走到地铁口并进站
const th = await p.evaluate(()=>window.gzl1.current.tianhe ? {x:window.gzl1.current.tianhe.x, z:window.gzl1.current.tianhe.z} : null);
await p.evaluate(({th})=>{ window.gzl1.player.teleport(th.x, th.z + 86, 0, 0.0); },{th});
await p.waitForTimeout(1500);
await p.evaluate(()=>window.gzl1.interactor.activate());
await p.waitForTimeout(2500);
await snap('2 进站（站厅）');
const idsStation = await p.evaluate(()=>window.gzl1.interactor.list().map(i=>i.id));
console.log('街区交互点:', JSON.stringify(idsStreet));
console.log('站厅交互点:', JSON.stringify(idsStation));
// 触发扶梯（若存在）
const esc = await p.evaluate(()=>{
  const it = window.gzl1.interactor;
  const c = it.list().find(x => /escalator/i.test(x.id));
  if (c) { it.activate(c.id); return c.id; }
  return null;
});
await p.waitForTimeout(3000);
await snap('3 扶梯后:' + esc);
const idsPlatform = await p.evaluate(()=>window.gzl1.interactor.list().map(i=>i.id));
console.log('扶梯后交互点:', JSON.stringify(idsPlatform));
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/CHAIN_PLATFORM.png'});
console.log('STEPS', JSON.stringify(steps));
await b.close();
