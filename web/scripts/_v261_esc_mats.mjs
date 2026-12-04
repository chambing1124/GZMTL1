
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:900,height:520}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=CJC&start=station',{waitUntil:'load',timeout:90000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:110000});
await p.waitForTimeout(2500);
const info = await p.evaluate(()=>{
  const c = window.gzl1.current; const out = { groups: {}, mats: [] };
  c.scene.traverse((o)=>{
    if (!o.isMesh) return;
    const n = o.name || '';
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (/Escalator|Stair/i.test(n)) {
      const key = n.replace(/[_.]?\d+$/,'').slice(0,22);
      out.groups[key] = (out.groups[key] ?? 0) + 1;
      if (out.mats.length < 6) out.mats.push([n.slice(0,20), m?.name ?? '?', m?.color ? '#'+m.color.getHexString() : '-']);
    }
  });
  return out;
});
console.log(JSON.stringify(info));
await b.close();
