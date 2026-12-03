
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=DSK&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(400);
const yl = await p.evaluate(()=>window.gzl1.current.yanglouA);
await p.evaluate(({yl})=>{ window.gzl1.player.teleport(yl.x, yl.z + 14, 0, 0.08); },{yl});
await p.waitForTimeout(1500);
// 找蓝色材质对象：遍历场景，列出靠近门口且材质偏蓝的
const info = await p.evaluate(({yl})=>{
  const out=[]; const THREE = window.gzl1.current.scene.constructor;
  window.gzl1.current.scene.traverse((o)=>{
    if(!o.isMesh) return;
    const wp=new o.position.constructor(); o.getWorldPosition(wp);
    if(Math.abs(wp.x-yl.x)<3 && Math.abs(wp.z-yl.z)<8 && wp.y<6){
      const mats = Array.isArray(o.material)?o.material:[o.material];
      for(const m of mats){ if(m && m.color && m.color.b > m.color.r+0.08) out.push([o.name, m.name||'?', m.color.getHexString(), +wp.x.toFixed(1), +wp.y.toFixed(1), +wp.z.toFixed(1)]); }
    }
  });
  return out.slice(0,10);
});
console.log('bluish', JSON.stringify(info));
await b.close();
