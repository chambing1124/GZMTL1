import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1000,height:600}});
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=CJC',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
const data=await p.evaluate(()=>{const out=[];window.gzl1.current.scene.traverse(o=>{if(!(o.isMesh||o.isInstancedMesh))return; if(!/Tree_Card|Tree_Close/i.test(o.name||''))return; const g=o.geometry; if(!g)return; g.computeBoundingBox(); const bb=g.boundingBox; out.push({name:o.name,inst:!!o.isInstancedMesh,vis:o.visible,pos:[o.position.x.toFixed(1),o.position.y.toFixed(1),o.position.z.toFixed(1)],min:bb?[bb.min.x.toFixed(1),bb.min.y.toFixed(1),bb.min.z.toFixed(1)]:null,max:bb?[bb.max.x.toFixed(1),bb.max.y.toFixed(1),bb.max.z.toFixed(1)]:null});});return out.slice(0,15);});
console.log(JSON.stringify(data));
await b.close();
