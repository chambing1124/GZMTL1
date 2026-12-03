
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=TYXL&start=station',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4000);
const info = await p.evaluate(()=>{
  const c = window.gzl1.current;
  const out = { origin: c.origin ? [c.origin.x, c.origin.y, c.origin.z] : null,
                trainZ: c.trainZ ?? null, zone: c.zone, playerY: +window.gzl1.player.position.y.toFixed(2) };
  // 找场景里名字含 platform/train/escalator 的对象
  const found = [];
  c.scene.traverse((o)=>{ if(o.isMesh && /platform|train|escalator|gate/i.test(o.name)) {
    const v = new (o.position.constructor)(); o.getWorldPosition(v);
    found.push([o.name.slice(0,28), +v.x.toFixed(1), +v.y.toFixed(1), +v.z.toFixed(1)]);
  }});
  out.found = found.slice(0, 18);
  return out;
});
console.log(JSON.stringify(info));
await b.close();
