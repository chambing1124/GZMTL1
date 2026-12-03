import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1600,height:900}});
await p.goto('http://localhost:5173/?lang=zh&scene=world&station=CJC',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000}); await p.waitForTimeout(900);
const out=await p.evaluate(async()=>{const T=await import('/node_modules/three/build/three.module.js');const cam=window.gzl1.engine.camera;const ray=new T.Raycaster();const pts=[[-0.62,-0.22],[0.62,-0.22],[-0.62,-0.18],[0.62,-0.18],[0,-0.18],[0,-0.25],[-0.3,-0.18],[0.3,-0.18]];return pts.map(([x,y])=>{ray.setFromCamera(new T.Vector2(x,y),cam);const h=ray.intersectObjects(window.gzl1.current.scene.children,true).slice(0,3);return {xy:[x,y],hits:h.map(q=>({d:+q.distance.toFixed(1),pos:q.object.position.toArray().map(v=>+v.toFixed(1)),geo:q.object.geometry?.type,col:q.object.material?.color?.getHexString?.(),name:q.object.name}))};});});
console.log(JSON.stringify(out,null,1));
await b.close();
