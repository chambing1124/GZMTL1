
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=DSK&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(400);
const yb = await p.evaluate(()=>window.gzl1.current.yanglouB);
// 第二跑楼梯底（3.8m 处）
await p.evaluate(({yb})=>{ const pl=window.gzl1.player; pl.teleport(yb.stair2.x0+0.9, yb.stair2.z1-0.5, 0, 0.02); pl.position.y = yb.floors[0]; },{yb});
await p.waitForTimeout(900);
const a = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(2)));
await p.keyboard.down('w'); await p.waitForTimeout(2600); await p.keyboard.up('w');
await p.waitForTimeout(600);
const c = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(2)));
// 转身看 B 的三层立面
await p.evaluate(({yb})=>{ const pl=window.gzl1.player; pl.teleport(yb.x, yb.z - 13, Math.PI, 0.12); },{yb});
await p.waitForTimeout(1600);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/YL_B3FRONT.png'});
console.log(JSON.stringify({a, c, f3: yb.floors[1]}));
await b.close();
