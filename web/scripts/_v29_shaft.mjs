
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const key=process.argv[2];
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=platform&station='+key+'&arrival=escalator',{waitUntil:'load',timeout:90000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:150000});
await p.waitForTimeout(1800);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.evaluate(()=>{const pl=window.gzl1.player; pl.teleport(5.0,1.4,-Math.PI/2,0.18); pl.position.y=0.05;});
for (let i=0;i<4;i++){
  await p.waitForTimeout(600);
  const st = await p.evaluate(()=>({id:window.gzl1.current?.id, y:+window.gzl1.player.position.y.toFixed(2), x:+window.gzl1.player.position.x.toFixed(2)}));
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/SH_'+key+'_'+i+'.png'});
  console.log(i, JSON.stringify(st));
}
console.log(JSON.stringify({errs:errs.slice(0,3)}));
await b.close();
