import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:800,height:450}});
await p.goto('http://localhost:5173/?lang=zh&scene=city&station=CJC&exit=C',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000}); await p.waitForTimeout(900);
console.log(JSON.stringify(await p.evaluate(async()=>{const THREE=await import('/node_modules/three/build/three.module.js');const cam=window.gzl1.engine.camera;const objs=[];window.gzl1.current.scene.traverse(o=>{if(o.isMesh&&o.visible)objs.push(o);});const out=[];for(const pt of [[0,0.75],[0,0.62],[-0.3,0.75]]){const rc=new THREE.Raycaster();rc.setFromCamera(new THREE.Vector2(pt[0],pt[1]),cam);const h=rc.intersectObjects(objs,false)[0];if(!h){out.push(null);continue;}const chain=[];let o=h.object;for(let i=0;i<5&&o;i++){chain.push({n:o.name,t:o.type});o=o.parent;}out.push({chain,mat:h.object.material?.name,matcolor:h.object.material?.color?.getHexString(),d:Math.round(h.distance),y:Math.round(h.point.y)});}return out;})));
await b.close();
