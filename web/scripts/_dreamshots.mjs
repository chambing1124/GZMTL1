import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const front={CJC:7.4,XMK:9.55,LSLY:11.7,DSK:9.5,TYXL:17.7,XL:13.6};
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
for(const st of ['CJC','XMK','LSLY','TYXL','XL']){const p=await b.newPage({viewport:{width:1000,height:600}});await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station='+st+'&start=street',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});await p.evaluate(({f})=>{const lm=window.gzl1.current.landmarkAt;const pl=window.gzl1.player;const px=lm.x-16,pz=lm.z+f-1;pl.teleport(px,pz,Math.atan2(-(lm.x-px),-(lm.z-pz)),0.04);document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();},{f:front[st]});await p.waitForTimeout(700);await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/dream_'+st+'.png'});await p.close();}
await b.close();
