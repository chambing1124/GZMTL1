import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:400,height:300}});
await p.goto('http://localhost:5173/?lang=zh',{waitUntil:'domcontentloaded',timeout:60000});
const out=await p.evaluate(async()=>{const T=await import('/node_modules/three/build/three.module.js');const {GLTFLoader}=await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');const l=new GLTFLoader();const res={};for(const f of ['SM_ChenHall.glb','SM_Train_L1.glb','SM_platform_underground.glb']){const g=await l.loadAsync('/assets/export/kit/'+f);const box=new T.Box3().setFromObject(g.scene);res[f]={min:box.min.toArray().map(v=>+v.toFixed(2)),max:box.max.toArray().map(v=>+v.toFixed(2))};}return res;});
console.log(JSON.stringify(out));
await b.close();
