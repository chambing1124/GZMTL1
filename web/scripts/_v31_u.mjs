
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const keys=process.argv.slice(2);
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
for (const key of keys) {
  const p=await b.newPage({viewport:{width:1280,height:720}});
  await p.goto('http://127.0.0.1:5178/?lang=zh&scene=platform&station='+key+'&arrival=escalator',{waitUntil:'load',timeout:90000});
  await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:150000});
  await p.waitForTimeout(2000);
  await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
  await p.evaluate(()=>{const pl=window.gzl1.player; pl.teleport(2.2,1.4,-Math.PI/2,0.16); pl.position.y=0.05;});
  await p.waitForTimeout(1000);
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/U_'+key+'_base.png'});
  await p.evaluate(()=>{const pl=window.gzl1.player; pl.teleport(5.2,1.4,-Math.PI/2,0.05); pl.position.y=4.4;});
  await p.waitForTimeout(500);
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/U_'+key+'_mid.png'});
  await p.close();
}
console.log('done');
await b.close();
