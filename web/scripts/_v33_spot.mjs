
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=XMK',{waitUntil:'load',timeout:90000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(1200);
const info = await p.evaluate(()=>{
  const c = window.gzl1.current;
  const s = c.scene;
  const V3 = c.origin.constructor;
  const B3 = new (Object.getPrototypeOf(c.scene).constructor === Object ? Object : Object)();
  // bbox of the merged concourse group
  let cg=null; s.traverse(o=>{ if(o===c.concourseGroup) cg=o; });
  let cgBox=null;
  if (cg) {
    const G = cg.children[0]; // any object -> Box3 via three
    const Three = window.__three || null;
    // build bbox manually from meshes
    let min=[1e9,1e9,1e9], max=[-1e9,-1e9,-1e9];
    cg.traverse(o=>{ if(!o.isMesh||!o.geometry) return; o.geometry.computeBoundingBox?.(); const bb=o.geometry.boundingBox; if(!bb) return; o.updateWorldMatrix(true,false);
      const pts=[[bb.min.x,bb.min.y,bb.min.z],[bb.max.x,bb.min.y,bb.min.z],[bb.min.x,bb.max.y,bb.min.z],[bb.max.x,bb.max.y,bb.min.z],[bb.min.x,bb.min.y,bb.max.z],[bb.max.x,bb.min.y,bb.max.z],[bb.min.x,bb.max.y,bb.max.z],[bb.max.x,bb.max.y,bb.max.z]];
      for(const [x,y,z] of pts){ const v=new V3(x,y,z).applyMatrix4(o.matrixWorld); min=[Math.min(min[0],v.x),Math.min(min[1],v.y),Math.min(min[2],v.z)]; max=[Math.max(max[0],v.x),Math.max(max[1],v.y),Math.max(max[2],v.z)]; }
    });
    cgBox={min:min.map(v=>+v.toFixed(1)), max:max.map(v=>+v.toFixed(1)), pos:cg.position.toArray().map(v=>+v.toFixed(1))};
  }
  // what stands in x 68..92, z -62..-38 ?
  const occ=[];
  s.traverse(o=>{ if(!o.isMesh||!o.geometry) return; o.geometry.computeBoundingBox?.(); const bb=o.geometry.boundingBox; if(!bb) return; o.updateWorldMatrix(true,false);
    const v=new V3().copy(bb.getCenter(new V3())).applyMatrix4(o.matrixWorld);
    if (v.x<68||v.x>92||v.z<-62||v.z>-38) return;
    const sz=new V3(); bb.getSize(sz);
    if (sz.x>40||sz.z>40) return;
    occ.push({n:o.name||'', x:+v.x.toFixed(1), y:+v.y.toFixed(1), z:+v.z.toFixed(1)});
  });
  return { cgBox, occCount: occ.length, occ: occ.slice(0,10), origin: c.origin.toArray().map(v=>+v.toFixed(1)) };
});
console.log(JSON.stringify(info));
await b.close();
