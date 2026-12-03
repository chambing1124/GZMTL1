import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
for(const st of ['XL','TYXL','DSK']){const p=await b.newPage({viewport:{width:1000,height:600}});await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station='+st+'&start=street',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});await p.evaluate(()=>{const pl=window.gzl1.player;pl.pitch=0.55;document.querySelector('.paused')?.classList.remove('visible');window.gzl1.engine.start();});await p.waitForTimeout(600);await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/sky_'+st+'.png'});console.log(st,await p.evaluate(()=>window.gzl1.player.position.toArray()));await p.close();}
await b.close();
