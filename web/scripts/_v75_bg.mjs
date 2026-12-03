
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=XMK',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(2000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
const shot = async (n,x,z,yaw,pitch=0.0,y=1.7) => {
  await p.evaluate(({x,z,yaw,pitch,y})=>{const pl=window.gzl1.player; pl.teleport(x,z,yaw,pitch); pl.position.y=y;},{x,z,yaw,pitch,y});
  await p.waitForTimeout(1000);
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/'+n+'.png'});
};
await shot('BG1_side', 218, -8, 2.35, -0.03);
await shot('BG2_back', 205, -12, 2.9, -0.02);
const dump = await p.evaluate(()=>{
  const s=window.gzl1.current.scene; const V=window.gzl1.player.position.constructor; const out=[];
  s.traverse(o=>{ if(!o.isMesh||!o.geometry) return; o.geometry.computeBoundingBox?.(); const bb=o.geometry.boundingBox; if(!bb) return; o.updateWorldMatrix(true,false);
    const c=bb.getCenter(new V()).applyMatrix4(o.matrixWorld); const sz=bb.getSize(new V());
    if (c.x<180||c.x>235||c.z<-35||c.z>-14) return;
    if (sz.y < 3) return;
    out.push({x:+c.x.toFixed(1), y0:+(c.y-sz.y/2).toFixed(2), y1:+(c.y+sz.y/2).toFixed(1), z:+c.z.toFixed(1), sx:+sz.x.toFixed(1), sy:+sz.y.toFixed(1), n:o.name||''});
  });
  return out.sort((a,b)=>a.y0-b.y0).slice(0,14);
});
console.log(JSON.stringify(dump));
await b.close();
