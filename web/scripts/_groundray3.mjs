import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:800,height:450}});
await p.goto('http://localhost:5173/?lang=zh&scene=city&station=DSK&exit=F',{waitUntil:'load'});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await p.waitForTimeout(800);
console.log(JSON.stringify(await p.evaluate(async()=>{const THREE=await import('/node_modules/three/build/three.module.js'); const pl=window.gzl1.player; const objs=[]; window.gzl1.current.scene.traverse(o=>{if(o.isMesh&&o.parent?.name!=='player_body')objs.push(o);}); const rc=new THREE.Raycaster(new THREE.Vector3(pl.position.x+1.5,5,pl.position.z),new THREE.Vector3(0,-1,0)); const hits=rc.intersectObjects(objs,false).slice(0,8); return {pos:pl.position.toArray(),hits:hits.map(h=>({y:h.point.y,name:h.object.name,mat:Array.isArray(h.object.material)?'':h.object.material?.name}))};})));
await b.close();
