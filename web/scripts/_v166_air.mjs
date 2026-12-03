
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
// 从 A 楼正向（南侧）走向门口
await p.evaluate(({A})=>{ window.gzl1.player.teleport(A.x, A.z - 9, Math.PI, 0.02); },{A});
await p.waitForTimeout(800);
const p0 = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(2)));
await p.keyboard.down('w'); await p.waitForTimeout(2600); await p.keyboard.up('w');
await p.waitForTimeout(600);
const p1 = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(2)));
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/YL_A_DOOR.png'});
// 再从另一侧试（北侧）
await p.evaluate(({A})=>{ window.gzl1.player.teleport(A.x, A.z + 9, 0, 0.02); },{A});
await p.waitForTimeout(800);
await p.keyboard.down('w'); await p.waitForTimeout(2600); await p.keyboard.up('w');
await p.waitForTimeout(600);
const p2 = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(2)));
console.log(JSON.stringify({p0, p1, p2, Az: A.z, hd: A.hd}));
await b.close();
