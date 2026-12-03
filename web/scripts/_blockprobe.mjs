import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:800,height:450}});
await p.goto('http://localhost:5173/?lang=zh&scene=city&station=DSK&exit=F',{waitUntil:'load'});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await p.waitForTimeout(1000);
console.log(JSON.stringify(await p.evaluate(()=>{const s=window.gzl1.current.scene;const pl=window.gzl1.current.ctx?.player||window.gzl1.player;const out={pos:pl?.position?.toArray(),yaw:pl?.yaw,groups:[]};s.traverse(o=>{if(o.name==='Cartoon blocks'||o.name==='Cute shops'||o.name==='Chibi crowd'||o.name==='Rounded furniture')out.groups.push({name:o.name,pos:o.position.toArray(),kids:o.children.slice(0,6).map(c=>c.position.toArray())});});return out;})));
await b.close();
