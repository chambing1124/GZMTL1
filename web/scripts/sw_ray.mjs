import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1000,height:600}});
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=CJC',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
const data=await p.evaluate(()=>{
 const s=window.gzl1.current.scene; const out=[]; const px=-96,pz=30;
 s.updateMatrixWorld(true);
 s.traverse(o=>{ if(!o.isMesh||!o.geometry) return; const g=o.geometry; g.computeBoundingBox(); if(!g.boundingBox) return; const bb=g.boundingBox.clone().applyMatrix4(o.matrixWorld);
  if(bb.min.x<=px&&bb.max.x>=px&&bb.min.z<=pz&&bb.max.z>=pz) out.push({y0:+bb.min.y.toFixed(2),y1:+bb.max.y.toFixed(2),dx:+(bb.max.x-bb.min.x).toFixed(1),dz:+(bb.max.z-bb.min.z).toFixed(1),color:o.material&&o.material.color?o.material.color.getHexString():'',map:!!(o.material&&o.material.map),type:g.type});
 });
 return out.sort((a,b)=>b.y1-a.y1).slice(0,12);
});
console.log(JSON.stringify(data));
await b.close();
