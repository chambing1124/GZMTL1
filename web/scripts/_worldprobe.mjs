import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:800,height:450}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=world&station=CJC',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000}); await p.waitForTimeout(1000);
console.log(JSON.stringify(await p.evaluate(async()=>{const THREE=await import('/node_modules/three/build/three.module.js');const c=window.gzl1.current; const cam=window.gzl1.engine.camera; const objs=[]; c.scene.traverse(o=>{if(o.isMesh)objs.push(o);}); const box=new THREE.Box3(); objs.forEach(o=>box.expandByObject(o)); const near=objs.filter(o=>Math.abs(o.position.z+18)<8).slice(0,10).map(o=>({p:o.position.toArray().map(v=>Math.round(v)),s:o.geometry?.type})); return {player:window.gzl1.player.position.toArray(), cam:cam.position.toArray(), meshes:objs.length, bbox:[box.min.toArray().map(v=>Math.round(v)),box.max.toArray().map(v=>Math.round(v))], near, errs:[]};})));
await b.close();
