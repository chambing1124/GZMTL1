import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:800,height:450}});
await p.goto('http://localhost:5173/?lang=zh&scene=city&station=LSLY&exit=C',{waitUntil:'load'});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000}); await p.waitForTimeout(900);
console.log(JSON.stringify(await p.evaluate(async()=>{const THREE=await import('/node_modules/three/build/three.module.js');const cam=window.gzl1.engine.camera;const objs=[];window.gzl1.current.scene.traverse(o=>{if(o.isMesh&&o.visible)objs.push(o);});const rc=new THREE.Raycaster();rc.setFromCamera(new THREE.Vector2(-0.5,0.0),cam);const hs=rc.intersectObjects(objs,false).slice(0,5);return hs.map(h=>({name:h.object.name,mat:h.object.material?.name,d:Math.round(h.distance),y:Math.round(h.point.y)}));})));
await b.close();
