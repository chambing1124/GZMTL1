import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:600,height:400}});
await p.goto('http://localhost:5173/?lang=zh',{waitUntil:'load',timeout:60000});
const out=await p.evaluate(async()=>{const T=await import('/node_modules/three/build/three.module.js');const A=window.gzl1.assets;const res={};for(const [f,names] of [['SM_platform_underground.glb',['PSD_N_Door_3-3','SM_Concourse_Slab','SM_Escalator_Up']],['SM_Train_L1.glb',['DOOR_C4_3_a','DOOR_C4_3_b']]]){const g=await A.gltf('/assets/export/kit/'+f);for(const n of names){const o=g.scene.getObjectByName(n);if(!o){res[n]='missing';continue;}const b=new T.Box3().setFromObject(o);res[n]={min:b.min.toArray().map(v=>+v.toFixed(2)),max:b.max.toArray().map(v=>+v.toFixed(2)),pos:o.position.toArray().map(v=>+v.toFixed(2)),rot:o.rotation.toArray().slice(0,3).map(v=>+v.toFixed(2)),scale:o.scale.toArray()};}}return res;});
console.log(JSON.stringify(out,null,1));
await b.close();
