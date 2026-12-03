
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=CJC&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3000);
const r = await p.evaluate(()=>{
  const sc = window.gzl1.current.scene;
  const boxes = [];
  sc.traverse((o)=>{
    if (!o.isMesh || !o.geometry) return;
    const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox;
    o.updateWorldMatrix(true,false);
    const m = o.matrixWorld.elements;
    // 8 corners
    let miny = 1e9, minx=1e9, maxx=-1e9, minz=1e9, maxz=-1e9;
    for (let i=0;i<8;i++){
      const x = (i&1)?bb.max.x:bb.min.x, y=(i&2)?bb.max.y:bb.min.y, z=(i&4)?bb.max.z:bb.min.z;
      const wx = m[0]*x+m[4]*y+m[8]*z+m[12];
      const wy = m[1]*x+m[5]*y+m[9]*z+m[13];
      const wz = m[2]*x+m[6]*y+m[10]*z+m[14];
      miny=Math.min(miny,wy); minx=Math.min(minx,wx); maxx=Math.max(maxx,wx);
      minz=Math.min(minz,wz); maxz=Math.max(maxz,wz);
    }
    boxes.push({minx,maxx,minz,maxz,miny});
  });
  // 悬浮检测：min.y 明显高于 0 且尺寸不大（排除天空/远景）
  const floating = boxes.filter(b=> b.miny > 0.35 && b.miny < 40 && (b.maxx-b.minx) < 120 && (b.maxz-b.minz) < 120)
    .map(b=>({x:+((b.minx+b.maxx)/2).toFixed(1), z:+((b.minz+b.maxz)/2).toFixed(1), y:+b.miny.toFixed(2), w:+(b.maxx-b.minx).toFixed(1), d:+(b.maxz-b.minz).toFixed(1)}));
  // 空气墙检测：碰撞段中点附近 1.5m 内没有实体
  const col = window.gzl1.current.collision;
  const segs = col.all || [];
  const solid = (x,z)=>{
    for (const b of boxes){
      if (x>b.minx-1.5 && x<b.maxx+1.5 && z>b.minz-1.5 && z<b.maxz+1.5 && b.miny < 2.2 && b.miny > -1) return true;
    }
    return false;
  };
  const air = [];
  let tested = 0;
  for (const s of segs){
    const ax=s.ax??s.x1, az=s.az??s.z1, bx=s.bx??s.x2, bz=s.bz??s.z2;
    if ([ax,az,bx,bz].some(v=>typeof v!=='number'||!isFinite(v))) continue;
    tested++;
    if (tested % 3) continue;
    const mx=(ax+bx)/2, mz=(az+bz)/2;
    if (!solid(mx,mz)) air.push([+mx.toFixed(1), +mz.toFixed(1)]);
  }
  return { boxes: boxes.length, segs: segs.length, floatingCount: floating.length, floating: floating.slice(0,14), airCount: air.length, air: air.slice(0,14) };
});
console.log(JSON.stringify(r));
await b.close();
