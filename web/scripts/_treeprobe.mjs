import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1000,height:600}});
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=CJC',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
const names=await p.evaluate(()=>{const out=[];window.gzl1.current.scene.traverse(o=>{if((o.isMesh||o.isInstancedMesh)&&o.name) out.push(o.name);});return [...new Set(out)].filter(n=>/tree|leaf|foliage|plant|veg|instance/i.test(n)).slice(0,50);});
console.log(JSON.stringify(names));
await b.close();
