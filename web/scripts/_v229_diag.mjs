
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=TYXL&start=station',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(3500);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(800);
const samples=[];
for (let i=0;i<6;i++){
  const s = await p.evaluate(()=>({
    cd2:+(window.gzl1.current.trainCountdown2 ?? -1).toFixed(1),
    st2:window.gzl1.current.trainState2 ?? null,
    dep:!!window.gzl1.current.departing,
    zone:window.gzl1.current.zone,
    running: window.gzl1.engine.running ?? null,
  }));
  samples.push(s);
  await p.waitForTimeout(1000);
}
console.log(JSON.stringify(samples));
await b.close();
