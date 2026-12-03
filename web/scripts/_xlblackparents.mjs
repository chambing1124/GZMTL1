import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});const p=await b.newPage({viewport:{width:900,height:600}});
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=XL&start=street',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
const d=await p.evaluate(()=>{const out=[];window.gzl1.current.scene.traverse(o=>{const m=o;if(!m.isMesh)return;const c=m.material?.color?.getHex?.();if(c===undefined||c>0x444444)return;const p=new o.position.constructor();m.getWorldPosition(p);if(p.y>8&&p.y<40){let chain=[],q=o;for(let i=0;i<6&&q;i++,q=q.parent)chain.push(q.name||q.type);out.push({c,py:+p.y.toFixed(1),chain});}});return out.slice(0,20);});
console.log(JSON.stringify(d));await b.close();
