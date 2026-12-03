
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
    if ((mxx-mnx) > 300 || (mxz-mnz) > 300) return;   // 地面/天空
    list.push({mnx,mxx,mny,mxy,mnz,mxz});
  });
  const solidAt=(x,z)=>{
    for(const b of list){
      if (x>b.mnx-0.8 && x<b.mxx+0.8 && z>b.mnz-0.8 && z<b.mxz+0.8 && b.mny<2.5 && b.mxy>0.6) return true;
    }
    return false;
  };
  const col=window.gzl1.current.collision;
  const segs=col.all||[];
  const air=[]; let tested=0;
  for(const s of segs){
    const ax=s.ax??s.x1, az=s.az??s.z1, bx=s.bx??s.x2, bz=s.bz??s.z2;
    if([ax,az,bx,bz].some(v=>typeof v!=='number'||!isFinite(v))) continue;
    tested++;
    if (tested % 2) continue;
    const mx=(ax+bx)/2, mz=(az+bz)/2;
    if (!solidAt(mx,mz)) air.push([+mx.toFixed(1), +mz.toFixed(1)]);
  }
  // 聚类，返回前 10 个位置
  return { segs: segs.length, tested, airCount: air.length, air: air.slice(0,10) };
});
console.log(JSON.stringify(r));
await b.close();
