
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const steps=[];
const snap = async (label) => {
  const s = await p.evaluate(()=>({
    zone: window.gzl1.current.zone,
    pos: window.gzl1.player.position.toArray().map(v=>+v.toFixed(1)),
    focus: window.gzl1.interactor.focused?.id ?? null,
  }));
  steps.push([label, s.zone, s.pos, s.focus]);
  return s;
};
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=TYXL&start=station',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4500);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(600);
await snap('站厅');
const list = await p.evaluate(()=>window.gzl1.interactor.list());
console.log('交互点数量:', list.length);
console.log('清单:', JSON.stringify(list).slice(0, 900));
await b.close();
