
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=platform&station=CJC&arrival=escalator',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(2000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.evaluate(()=>{const pl=window.gzl1.player; pl.teleport(5.0,1.4,-Math.PI/2,0.12); pl.position.y=0.05;});
const out=[];
for (let i=0;i<6;i++){
  await p.waitForTimeout(700);
  out.push(await p.evaluate(()=>({id:window.gzl1.current?.id, x:+window.gzl1.player.position.x.toFixed(1), y:+window.gzl1.player.position.y.toFixed(2)})));
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/CJC_ride_'+i+'.png'});
}
console.log(JSON.stringify({out, errs:errs.slice(0,3)}));
await b.close();
