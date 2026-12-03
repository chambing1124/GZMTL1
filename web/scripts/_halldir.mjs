import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:800,height:450}});
await p.goto('http://localhost:5173/?lang=zh&scene=shop&station=XMK&shop=XMK-S3',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000}); await p.waitForTimeout(700);
await p.evaluate(()=>window.gzl1.player.teleport(0,-20.2,0,0)); await p.waitForTimeout(200); await p.keyboard.press('e'); await p.waitForTimeout(1000);
console.log(JSON.stringify(await p.evaluate(async()=>{const THREE=await import('/node_modules/three/build/three.module.js');const cam=window.gzl1.engine.camera;const v=await cam.getWorldDirection(new THREE.Vector3());const c=window.gzl1.current;return {pos:window.gzl1.player.position.toArray(),yaw:window.gzl1.player.yaw,cam:cam.position.toArray(),dir:v.toArray(),room:c.hallRoom?{vis:c.hallRoom.visible,pos:c.hallRoom.position.toArray()}:null,kit:c.scene.getObjectByName('Temple interior kit')?.position.toArray()};})));
await b.close();
