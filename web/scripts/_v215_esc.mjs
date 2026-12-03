
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const steps=[];
const snap = async (label) => {
  const s = await p.evaluate(()=>({
    zone: window.gzl1.current.zone,
    y: +window.gzl1.player.position.y.toFixed(2),
    focus: window.gzl1.interactor.focused?.id ?? null,
    label: window.gzl1.interactor.focused?.label?.() ?? null,
  }));
  steps.push([label, s.zone, s.y, s.focus, s.label]);
  return s;
};
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=TYXL&start=station',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4500);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(600);
await snap('站厅');
// 找扶梯交互点
const ids = await p.evaluate(()=>window.gzl1.interactor.list?.().map(x=>x.id) ?? Object.keys(window.gzl1.interactor));
console.log('interactors:', JSON.stringify(ids).slice(0, 400));
// 尝试激活扶梯方向/扶梯
const ok = await p.evaluate(()=>{
  const it = window.gzl1.interactor;
  const cand = (it.list?.() ?? []).find(x => /escalator|扶梯/i.test(x.id) || /扶梯/.test(x.label?.() ?? ''));
  if (!cand) return null;
  it.activate(cand.id);
  return cand.id;
});
await p.waitForTimeout(2500);
await snap('激活扶梯后:' + ok);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/CHAIN_ESC.png'});
console.log(JSON.stringify(steps));
await b.close();
