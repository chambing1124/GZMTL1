import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1200,height:700}});
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=CJC',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
for (const [x,z] of [[-96,12],[-90,12],[-80,12],[-70,12]]) {
 await p.evaluate(([x,z])=>{const pl=window.gzl1.player; pl.teleport(x,z,0,0); pl.heightAt=()=>0; pl.position.y=0;},[x,z]);
 await p.waitForTimeout(300);
 await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/sw_'+x+'.png'});
}
await b.close(); console.log('ok');
