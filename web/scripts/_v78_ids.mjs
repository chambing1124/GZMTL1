
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=XMK',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(1500);
const info = await p.evaluate(()=>{
  const c = window.gzl1.current; const s = c.scene; const V = c.origin.constructor;
  const chars = (c.people||[]).map(o=>({x:+o.position.x.toFixed(1), z:+o.position.z.toFixed(1), act:o.activity}));
  const walkers = (c.streetWalkers||[]).map(w=>({x:+w.c.position.x.toFixed(1), z:+w.c.position.z.toFixed(1)}));
  const meshes=[];
  s.traverse(o=>{ if(!o.isMesh||!o.geometry) return; o.geometry.computeBoundingBox?.(); const bb=o.geometry.boundingBox; if(!bb) return; o.updateWorldMatrix(true,false);
    const cen = bb.getCenter(new V()).applyMatrix4(o.matrixWorld); const sz = bb.getSize(new V());
    if (cen.x < 80 || cen.x > 115 || cen.z < -60 || cen.z > -48) return;
    if (sz.y < 1.2) return;
    meshes.push({x:+cen.x.toFixed(1), y:+cen.y.toFixed(1), z:+cen.z.toFixed(1), sx:+sz.x.toFixed(1), sy:+sz.y.toFixed(1), n:o.name||''});
  });
  return { origin:[c.origin.x, c.origin.z], chars: chars.slice(0,12), walkers: walkers.slice(0,10), meshes: meshes.slice(0,14) };
});
console.log(JSON.stringify(info));
await b.close();
