import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:800,height:450}});
await p.goto('http://localhost:5173/?lang=zh&scene=city&station=XMK&exit=C',{waitUntil:'load'});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000}); await p.waitForTimeout(800);
console.log(JSON.stringify(await p.evaluate(async()=>{const THREE=await import('/node_modules/three/build/three.module.js');const out=[];window.gzl1.current.scene.traverse(o=>{if(!o.isMesh)return;const b=new THREE.Box3().setFromObject(o);const h=b.max.y-b.min.y;if(h>28&&out.length<15)out.push({name:o.name,mat:o.material?.name,cls:o.material?.userData?.cityClass,h:Math.round(h),c:b.getCenter(new THREE.Vector3()).toArray().map(v=>Math.round(v))});});return out;})));
await b.close();
