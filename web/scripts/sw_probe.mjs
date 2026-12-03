import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1000,height:600}});
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=CJC',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
const data=await p.evaluate(()=>{
 const s=window.gzl1.current.scene; const out=[];
 s.traverse(o=>{ if(!o.isMesh) return; const g=o.geometry; if(!g) return; g.computeBoundingBox(); const bb=g.boundingBox; if(!bb) return;
  const dx=bb.max.x-bb.min.x, dy=bb.max.y-bb.min.y, dz=bb.max.z-bb.min.z;
  if(dx>15&&dz>15&&o.position.y<2) out.push({type:g.type,dx:+dx.toFixed(1),dy:+dy.toFixed(2),dz:+dz.toFixed(1),y:+o.position.y.toFixed(2),color:o.material&&o.material.color?o.material.color.getHexString():'',map:!!(o.material&&o.material.map)});
 });
 return out.slice(0,20);
});
console.log(JSON.stringify(data));
await b.close();
