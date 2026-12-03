import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1100,height:650}});
await p.goto('http://localhost:5173/?lang=zh&scene=shop&station=XL&shop=XL-S1',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:60000});
await p.evaluate(()=>{const pl=window.gzl1.player;pl.yaw=Math.PI;pl.pitch=0;pl.position.z=-2.2;document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();});await p.waitForTimeout(600);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/shop_door2.png'});await b.close();
