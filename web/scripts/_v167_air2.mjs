
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=DSK&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(400);
const A = await p.evaluate(()=>window.gzl1.current.yanglouA);
await p.evaluate(({A})=>{ window.gzl1.player.teleport(A.x, A.z - 9, Math.PI, 0.02); },{A});
await p.waitForTimeout(700);
await p.keyboard.down('w'); await p.waitForTimeout(2800); await p.keyboard.up('w');
await p.waitForTimeout(600);
const inA = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(2)));
// 找楼梯：在 A 楼内沿 +X 侧走
const st = A.stair;
await p.evaluate(({A})=>{ const pl=window.gzl1.player; pl.teleport((A.stair.x0+A.stair.x1)/2, A.stair.z1-0.6, 0, 0.02); },{A});
await p.waitForTimeout(700);
const s0 = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(2)));
await p.keyboard.down('w'); await p.waitForTimeout(2400); await p.keyboard.up('w');
await p.waitForTimeout(500);
const s1 = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(2)));
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/YL_A_STAIR.png'});
console.log(JSON.stringify({inA, s0, s1, top: A.floors[0]}));
await b.close();
