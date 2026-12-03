
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const key=process.argv[2];
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=platform&station='+key+'&arrival=escalator',{waitUntil:'load',timeout:90000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:150000});
await p.waitForTimeout(1500);
const st0 = await p.evaluate(()=>({deckY: window.gzl1.current.deckY, ground: window.gzl1.current.groundStation, id: window.gzl1.current.id}));
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.evaluate(()=>{const pl=window.gzl1.player; pl.teleport(5.0,1.4,-Math.PI/2,0.1); pl.position.y=0.05;});
const samples=[];
for (let i=0;i<8;i++){
  await p.waitForTimeout(700);
  samples.push(await p.evaluate(()=>({id:window.gzl1.current?.id, p:window.gzl1.player.position.toArray().map(v=>+v.toFixed(2))})));
}
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/RIDE_'+key+'.png'});
console.log(JSON.stringify({key, st0, samples}));
await b.close();
