import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:800,height:450}});
await p.goto('http://localhost:5173/?lang=zh&scene=city&station=LSLY&exit=C',{waitUntil:'load'});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000}); await p.waitForTimeout(900);
console.log(JSON.stringify(await p.evaluate(async()=>{const THREE=await import('/node_modules/three/build/three.module.js');const cam=window.gzl1.engine.camera;const objs=[];window.gzl1.current.scene.traverse(o=>{if(o.isMesh&&o.visible)objs.push(o);});const rc=new THREE.Raycaster();rc.setFromCamera(new THREE.Vector2(-0.35,0.65),cam);const h=rc.intersectObjects(objs,false)[0];if(!h)return null;const chain=[];let o=h.object;while(o){chain.push({name:o.name,type:o.type});o=o.parent;}return {chain,color:h.object.material?.color?.getHexString(),mat:h.object.material?.name,geo:h.object.geometry?.type};})));
await b.close();
