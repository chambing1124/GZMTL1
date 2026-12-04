
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1000,height:560}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=CJC&start=station',{waitUntil:'load',timeout:90000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:110000});
await p.waitForTimeout(2200);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(400);
// 站厅层（0.45）看向扶梯
const o = await p.evaluate(()=>{ const c=window.gzl1.current; return {x:c.origin.x, z:c.origin.z, deck:c.deckY}; });
await p.evaluate(({o})=>{ window.gzl1.player.teleport(o.x + 24, 0.5, o.z + 4, 0.0); },{o});
await p.waitForTimeout(1500);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/CONC_045.png'});
// 站台层（deck）看向扶梯
await p.evaluate(({o})=>{ window.gzl1.player.teleport(o.x - 24, o.deck + 0.1, o.z + 4, 0.0); },{o});
await p.waitForTimeout(1500);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/CONC_DECK.png'});
// 统计重复几何：同名/近似位置的 mesh
const dup = await p.evaluate(()=>{
  const c = window.gzl1.current; const rows = [];
  c.scene.traverse((m)=>{ if(!m.isMesh) return;
    const n = m.name || ''; if (!/Escalator|Stair|Concourse|Slab|Ceiling/i.test(n)) return;
    const v = new m.position.constructor(); m.getWorldPosition(v);
    rows.push([n.slice(0,26), +v.x.toFixed(0), +v.y.toFixed(1), +v.z.toFixed(0)]);
  });
  return rows.slice(0, 40);
});
console.log(JSON.stringify(dup));
await b.close();
