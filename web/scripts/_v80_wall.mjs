
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=XMK',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(1500);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
const seg = await p.evaluate(()=>{
  const c=window.gzl1.current; const segs=c.collision.segments();
  const west = segs.filter(s=>Math.max(s.ax,s.bx) < 60 && Math.abs((s.az+s.bz)/2 + 47.3) < 12);
  return { total: segs.length, westCount: west.length, sample: west.slice(0,6).map(s=>[+s.ax.toFixed(0),+s.az.toFixed(0),+s.bx.toFixed(0),+s.bz.toFixed(0)]) };
});
// 沿街向西走 8 秒，看会不会被挡
await p.evaluate(()=>{const pl=window.gzl1.player; pl.teleport(120,-47.3,Math.PI/2,0); pl.position.y=0.5;});
await p.waitForTimeout(500);
const x0 = await p.evaluate(()=>+window.gzl1.player.position.x.toFixed(1));
await p.evaluate(()=>window.gzl1.input.keys.add('KeyW'));
await p.waitForTimeout(8000);
await p.evaluate(()=>window.gzl1.input.keys.delete('KeyW'));
const x1 = await p.evaluate(()=>+window.gzl1.player.position.x.toFixed(1));
console.log(JSON.stringify({seg, x0, x1, moved:+(x0-x1).toFixed(1)}));
await b.close();
