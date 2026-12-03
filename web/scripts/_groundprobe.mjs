import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:800,height:450}});
await p.goto('http://localhost:5173/?lang=zh&scene=city&station=DSK&exit=F',{waitUntil:'load'});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await p.waitForTimeout(800);
console.log(JSON.stringify(await p.evaluate(()=>{const out=[];window.gzl1.current.scene.traverse(o=>{if(o.isMesh&&o.material&&out.length<30){const m=o.material;if(/ground|paving|plaza|road|asphalt/i.test(o.name+m.name))out.push({mesh:o.name,mat:m.name,cls:m.userData.cityClass,map:!!m.map,color:m.color.getHexString()});}});return out;})));
await b.close();
