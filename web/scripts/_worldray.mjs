import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1600,height:900}});
await p.goto('http://localhost:5173/?lang=zh&scene=world&station=CJC',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000}); await p.waitForTimeout(900);
const out=await p.evaluate(async()=>{const T=await import('/node_modules/three/build/three.module.js');const cam=window.gzl1.engine.camera;const ray=new T.Raycaster();const res=[];for(const [x,y] of [[0.2,0.55],[-0.5,0.55],[0.5,0.55],[-0.8,0.55],[0,0.7]]){ray.setFromCamera(new T.Vector2(x,y),cam);const hits=ray.intersectObjects(window.gzl1.current.scene.children,true);res.push({xy:[x,y],hits:hits.slice(0,3).map(h=>({d:Math.round(h.distance*10)/10,type:h.object.geometry?.type,pos:h.object.position.toArray().map(v=>Math.round(v)),mat:Array.isArray(h.object.material)?'arr':(h.object.material?.color?.getHexString?.()+' '+h.object.material?.type)}))});}return res;});
console.log(JSON.stringify(out));
await b.close();
