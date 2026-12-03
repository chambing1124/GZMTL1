import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:800,height:450}});
await p.goto('http://localhost:5173/?lang=zh&scene=shop&station=XMK&shop=XMK-S3',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000}); await p.waitForTimeout(700);
await p.evaluate(()=>window.gzl1.player.teleport(0,-20.2,0,0)); await p.waitForTimeout(200); await p.keyboard.press('e'); await p.waitForTimeout(1100);
console.log(JSON.stringify(await p.evaluate(()=>{const c=window.gzl1.current; const cam=window.gzl1.engine.camera; const room=c.hallRoom; const kit=c.scene.getObjectByName('Temple interior kit'); return {pos:window.gzl1.player.position.toArray(),yaw:window.gzl1.player.yaw,cam:cam.position.toArray(),dir:cam.getWorldDirection(new window.THREE.Vector3()).toArray(),room:room?{vis:room.visible,children:room.children.length}:null,kit:kit?{vis:kit.visible,pos:kit.position.toArray()}:null};})));
await b.close();
