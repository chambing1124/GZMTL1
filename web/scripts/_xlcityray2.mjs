import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});const p=await b.newPage({viewport:{width:1200,height:700}});
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=XL&start=street',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
const d=await p.evaluate(async()=>{const T=await import('/@fs/C:/Users/18312/GZL1_Project/web/node_modules/three/build/three.module.js');const cam=window.gzl1.engine.camera;const rc=new T.Raycaster();const out=[];for(let x=200;x<1000;x+=60)for(let y=20;y<260;y+=40){rc.setFromCamera(new T.Vector2(x/1200*2-1,-(y/700)*2+1),cam);const h=rc.intersectObjects(window.gzl1.current.scene.children,true)[0];if(!h)continue;const c=h.object.material?.color?.getHex?.();if(c!==undefined&&c<0x444444&&h.point.y>8)out.push({x,y,n:h.object.name,par:h.object.parent?.name,c,py:+h.point.y.toFixed(1),dist:+h.distance.toFixed(1)});}return out.slice(0,30);});
console.log(JSON.stringify(d));await b.close();
