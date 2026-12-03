import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:800,height:450}});
await p.goto('http://localhost:5173/?lang=zh&scene=city&station=DSK&exit=F',{waitUntil:'load'});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await p.waitForTimeout(1000);
console.log(JSON.stringify(await p.evaluate(()=>{const out=[];window.gzl1.current.scene.traverse(o=>{const m=o.material;if(o.isMesh&&m&&m.isMeshStandardMaterial&&out.length<12)out.push({name:o.name,cls:m.userData.cityClass,color:m.color.getHexString(),map:!!m.map,rough:m.roughness});});return out;})));
await b.close();
