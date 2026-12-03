
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=CJC&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3000);
const r = await p.evaluate(()=>{
  const sc = window.gzl1.current.scene;
  const bb = (o)=>{
    let minx=1e9,maxx=-1e9,miny=1e9,maxy=-1e9,minz=1e9,maxz=-1e9,n=0;
    o.traverse((c)=>{
      if(!c.isMesh||!c.geometry) return; const g=c.geometry;
      if(!g.boundingBox) g.computeBoundingBox();
      const gb=g.boundingBox; c.updateWorldMatrix(true,false); const m=c.matrixWorld.elements;
      for(let i=0;i<8;i++){
        const x=(i&1)?gb.max.x:gb.min.x, y=(i&2)?gb.max.y:gb.min.y, z=(i&4)?gb.max.z:gb.min.z;
        const wx=m[0]*x+m[4]*y+m[8]*z+m[12], wy=m[1]*x+m[5]*y+m[9]*z+m[13], wz=m[2]*x+m[6]*y+m[10]*z+m[14];
        minx=Math.min(minx,wx);maxx=Math.max(maxx,wx);miny=Math.min(miny,wy);maxy=Math.max(maxy,wy);minz=Math.min(minz,wz);maxz=Math.max(maxz,wz);n++;
      }
    });
    return n?{minx,maxx,miny,maxy,minz,maxz,n}:null;
  };
  const groups=[];
  sc.children.forEach((o)=>{
    if(!(o.isGroup||o.isMesh)) return;
    const box=bb(o); if(!box) return;
    const w=box.maxx-box.minx, d=box.maxz-box.minz;
    if (w>400||d>400) return;            // 地面/天空/远景
    groups.push({name:o.name||o.type, x:+((box.minx+box.maxx)/2).toFixed(1), z:+((box.minz+box.maxz)/2).toFixed(1), minY:+box.miny.toFixed(2), w:+w.toFixed(1), d:+d.toFixed(1)});
  });
  const floating = groups.filter(g=>g.minY>0.4).sort((a,b)=>b.minY-a.minY).slice(0,16);
  return { groups: groups.length, floatingCount: groups.filter(g=>g.minY>0.4).length, floating };
});
console.log(JSON.stringify(r));
await b.close();
