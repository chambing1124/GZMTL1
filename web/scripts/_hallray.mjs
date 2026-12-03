import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:800,height:450}});
await p.goto('http://localhost:5173/?lang=zh&scene=shop&station=XMK&shop=XMK-S3',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000}); await p.waitForTimeout(700);
await p.evaluate(()=>window.gzl1.player.teleport(0,-20.2,0,0)); await p.waitForTimeout(200); await p.keyboard.press('e'); await p.waitForTimeout(1000);
console.log(JSON.stringify(await p.evaluate(async()=>{const THREE=await import('/node_modules/three/build/three.module.js');const cam=window.gzl1.engine.camera;const objs=[];window.gzl1.current.scene.traverse(o=>{if(o.isMesh&&o.visible)objs.push(o);});const rc=new THREE.Raycaster();const out=[];for(const ndc of [[0,0],[0,0.5],[0,-0.5]]){rc.setFromCamera(new THREE.Vector2(ndc[0],ndc[1]),cam);const h=rc.intersectObjects(objs,false)[0];out.push(h?{n:h.object.name,m:h.object.material?.name,d:Math.round(h.distance),pt:h.point.toArray().map(x=>Math.round(x))}:null);}return out;})));
await b.close();
