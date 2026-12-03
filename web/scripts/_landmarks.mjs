import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
for(const st of ['CJC','XMK','LSLY','DSK','TYXL','XL']){const p=await b.newPage({viewport:{width:1000,height:600}});await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station='+st+'&start=street',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});await p.evaluate(()=>{const w=window.gzl1.current,lm=w.landmarkAt;if(!lm)return;const pl=window.gzl1.player;pl.teleport(lm.x-4,lm.z+17,Math.atan2(-4,17),0.08);document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();});await p.waitForTimeout(700);await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/lm_'+st+'.png'});console.log(st);await p.close();}
await b.close();
