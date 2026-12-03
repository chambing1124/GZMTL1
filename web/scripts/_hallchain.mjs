import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:800,height:450}});
await p.goto('http://localhost:5173/?lang=zh&scene=shop&station=XMK&shop=XMK-S3',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000}); await p.waitForTimeout(700);
await p.evaluate(()=>window.gzl1.player.teleport(0,-20.2,0,0)); await p.waitForTimeout(200); await p.keyboard.press('e'); await p.waitForTimeout(1000);
console.log(JSON.stringify(await p.evaluate(async()=>{const THREE=await import('/node_modules/three/build/three.module.js');const cam=window.gzl1.engine.camera;const objs=[];window.gzl1.current.scene.traverse(o=>{if(o.isMesh&&o.visible)objs.push(o);});const rc=new THREE.Raycaster();rc.setFromCamera(new THREE.Vector2(0,0),cam);const h=rc.intersectObjects(objs,false)[0];if(!h)return null;const chain=[];let o=h.object;for(let i=0;i<8&&o;i++){chain.push({n:o.name,t:o.type,pos:o.position.toArray().map(x=>Math.round(x))});o=o.parent;}return {chain,geo:h.object.geometry?.type,mat:h.object.material?.type,side:h.object.material?.side};})));
await b.close();
