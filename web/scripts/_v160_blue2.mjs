
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=DSK&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(400);
const vals = await p.evaluate(()=>{
  const out=[]; const scn = window.gzl1.current.scene;
  scn.traverse((o)=>{
    if(!o.isMesh) return;
    const mats = Array.isArray(o.material)?o.material:[o.material];
    for(const m of mats){
      if(m && m.color && m.color.b > m.color.r + 0.08){
        const wp = new (o.position.constructor)(); o.getWorldPosition(wp);
        out.push([o.name.slice(0,24), m.color.getHexString(), +wp.x.toFixed(1), +wp.y.toFixed(1), +wp.z.toFixed(1)]);
      }
    }
  });
  return out.slice(0,20);
});
console.log('BLUISH', JSON.stringify(vals));
const A = await p.evaluate(()=>window.gzl1.current.yanglouA);
const B = await p.evaluate(()=>window.gzl1.current.yanglouB);
console.log('A', JSON.stringify(A), 'B', JSON.stringify(B));
await b.close();
