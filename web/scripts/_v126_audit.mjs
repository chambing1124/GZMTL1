
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=CJC&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3000);
const r = await p.evaluate(()=>{
  const sc = window.gzl1.current.scene;
  const list=[];
  sc.traverse((o)=>{
    if(!o.isMesh||!o.geometry) return;
    const g=o.geometry; if(!g.boundingBox) g.computeBoundingBox();
    const gb=g.boundingBox; o.updateWorldMatrix(true,false); const m=o.matrixWorld.elements;
    let mnx=1e9,mxx=-1e9,mny=1e9,mxy=-1e9,mnz=1e9,mxz=-1e9;
    for(let i=0;i<8;i++){
      const x=(i&1)?gb.max.x:gb.min.x, y=(i&2)?gb.max.y:gb.min.y, z=(i&4)?gb.max.z:gb.min.z;
      const wx=m[0]*x+m[4]*y+m[8]*z+m[12], wy=m[1]*x+m[5]*y+m[9]*z+m[13], wz=m[2]*x+m[6]*y+m[10]*z+m[14];
      mnx=Math.min(mnx,wx);mxx=Math.max(mxx,wx);mny=Math.min(mny,wy);mxy=Math.max(mxy,wy);mnz=Math.min(mnz,wz);mxz=Math.max(mxz,wz);
    }
    list.push({mnx,mxx,mny,mxy,mnz,mxz,o});
  });
  const floating=[];
  for(const a of list){
    if(a.mny <= 0.4 || a.mny > 40) continue;
    const w=a.mxx-a.mnx, d=a.mxz-a.mnz;
    if(w>200||d>200) continue;
    // 下方是否有东西托着（XZ 相交 且 其顶面接近 a 的底面）
    let supported=false;
    for(const b2 of list){
      if(b2===a) continue;
      if(b2.mxx < a.mnx-0.3 || b2.mnx > a.mxx+0.3) continue;
      if(b2.mxz < a.mnz-0.3 || b2.mnz > a.mxz+0.3) continue;
      if(Math.abs(b2.mxy - a.mny) < 0.8) { supported=true; break; }
      if(b2.mny < 0.3 && b2.mxy >= a.mny - 0.5) { supported=true; break; }
    }
    if(!supported) floating.push({ x:+((a.mnx+a.mxx)/2).toFixed(1), z:+((a.mnz+a.mxz)/2).toFixed(1), y:+a.mny.toFixed(2), w:+w.toFixed(1), d:+d.toFixed(1) });
  }
  return { total: list.length, floatingCount: floating.length, floating: floating.slice(0,12) };
});
console.log(JSON.stringify(r));
await b.close();
