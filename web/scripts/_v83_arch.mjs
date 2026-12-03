
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=XMK',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(1500);
const dump = await p.evaluate(()=>{
  const c=window.gzl1.current; const s=c.scene; const V=c.origin.constructor; const out=[];
  s.traverse(o=>{ if(!o.isMesh||!o.geometry) return; o.geometry.computeBoundingBox?.(); const bb=o.geometry.boundingBox; if(!bb) return; o.updateWorldMatrix(true,false);
    const cen = bb.getCenter(new V()).applyMatrix4(o.matrixWorld); const sz = bb.getSize(new V());
    if (cen.x < 30 || cen.x > 115 || cen.z < -62 || cen.z > -48) return;
    if (sz.y < 2.5 || sz.y > 6) return;
    if (sz.x > 10 || sz.z > 10) return;
    out.push({x:+cen.x.toFixed(1), y:+cen.y.toFixed(1), z:+cen.z.toFixed(1), sx:+sz.x.toFixed(1), sy:+sz.y.toFixed(1), sz:+sz.z.toFixed(1), col:o.material?.color?'#'+o.material.color.getHexString():'', n:o.name||''});
  });
  return out;
});
console.log(JSON.stringify(dump));
await b.close();
