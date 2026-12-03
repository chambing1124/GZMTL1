import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1200,height:675}});
await p.goto('http://localhost:5173/?lang=zh&scene=city&station=XMK&exit=C',{waitUntil:'load'});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await p.waitForTimeout(800);
const info=await p.evaluate(async()=>{
  const g=await window.gzl1.assets.gltf('/assets/export/guangxiao/guangxiao_gate.glb');
  const THREE=await import('/node_modules/three/build/three.module.js');
  const box=new THREE.Box3().setFromObject(g.scene);
  let meshes=0; g.scene.traverse(o=>{if(o.isMesh)meshes++;});
  return {min:box.min.toArray(),max:box.max.toArray(),meshes,children:g.scene.children.length};
});
console.log(JSON.stringify(info));
await b.close();
