
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=XMK',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(1500);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
const shot = async (n,x,z,yaw,pitch=0.05,y=1.7) => {
  await p.evaluate(({x,z,yaw,pitch,y})=>{const pl=window.gzl1.player; pl.teleport(x,z,yaw,pitch); pl.position.y=y;},{x,z,yaw,pitch,y});
  await p.waitForTimeout(900);
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/'+n+'.png'});
};
await shot('S1_behind', 200, -30, Math.PI, 0.02);
await shot('S2_right', 205, -45, Math.PI*0.75, 0.06);
const dump = await p.evaluate(()=>{
  const s=window.gzl1.current.scene; const V=window.gzl1.player.position.constructor; const out=[];
  s.traverse(o=>{ if(!o.isMesh||!o.geometry) return; o.geometry.computeBoundingBox?.(); const bb=o.geometry.boundingBox; if(!bb) return; o.updateWorldMatrix(true,false);
    const c=bb.getCenter(new V()).applyMatrix4(o.matrixWorld); const sz=bb.getSize(new V());
    if (c.x<215||c.x>275||c.z<-45||c.z>-10) return;
    if (sz.x>30) return;
    out.push({x:+c.x.toFixed(1), y:+c.y.toFixed(1), z:+c.z.toFixed(1), sx:+sz.x.toFixed(1), sy:+sz.y.toFixed(1), n:o.name||''});
  });
  return out.slice(0,25);
});
console.log(JSON.stringify(dump));
await b.close();
