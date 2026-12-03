
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=platform&station=XMK&arrival=escalator',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(2000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.evaluate(()=>{const pl=window.gzl1.player; pl.teleport(9.0,1.4,-Math.PI/2,0.03); pl.position.y=5.25;});
await p.waitForTimeout(1500);
const counts = await p.evaluate(()=>{let p=0,h=0,d=0,a=0,m=0; window.gzl1.current.scene.traverse(o=>{ if(o.isPointLight)p++; else if(o.isHemisphereLight)h++; else if(o.isDirectionalLight)d++; else if(o.isAmbientLight)a++; }); return {p,h,d,a};});
const f1 = await p.evaluate(()=>new Promise(r=>{let n=0;const t0=performance.now();const tick=()=>{n++; if(performance.now()-t0<1500) requestAnimationFrame(tick); else r(Math.round(n/((performance.now()-t0)/1000)));}; requestAnimationFrame(tick);}));
await p.waitForTimeout(500);
const f2 = await p.evaluate(()=>new Promise(r=>{let n=0;const t0=performance.now();const tick=()=>{n++; if(performance.now()-t0<1500) requestAnimationFrame(tick); else r(Math.round(n/((performance.now()-t0)/1000)));}; requestAnimationFrame(tick);}));
console.log(JSON.stringify({counts, f1, f2}));
await b.close();
