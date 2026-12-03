import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});const p=await b.newPage({viewport:{width:900,height:600}});
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=XL&start=street',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
const d=await p.evaluate(()=>{const out=[];window.gzl1.current.scene.traverse(o=>{const m=o;if(!m.isMesh)return;const c=m.material?.color?.getHex?.();if(c!==0x1a2a2e&&c!==0x3b353b)return;const v=new o.position.constructor();m.getWorldPosition(v);if(v.y>8)out.push({c:[v.x,v.y,v.z].map(n=>+n.toFixed(1)),par:m.parent?.name,pg:m.parent?.parent?.name});});return out.slice(0,15);});
console.log(JSON.stringify(d));await b.close();
