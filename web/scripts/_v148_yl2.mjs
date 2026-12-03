
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=DSK&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(500);
const yl = await p.evaluate(()=>window.gzl1.current.yanglouA);
// 站门口
await p.evaluate(({yl})=>{ window.gzl1.player.teleport(yl.x, yl.z + 9, 0, 0.02); },{yl});
await p.waitForTimeout(1600);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/YL_B1.png'});
// 走进去再走到楼梯口
await p.keyboard.down('w'); await p.waitForTimeout(3200); await p.keyboard.up('w');
await p.waitForTimeout(400);
const p1 = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(2)));
// 朝楼梯方向走
await p.evaluate(({yl})=>{ const pl=window.gzl1.player; pl.teleport(yl.stair.x0+0.6, yl.stair.z1-0.3, 0, 0.02); },{yl});
await p.waitForTimeout(900);
const p2 = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(2)));
// 沿楼梯往上走（-Z 方向）
await p.evaluate(()=>{ const pl=window.gzl1.player; pl.yaw = Math.PI; });
await p.keyboard.down('w'); await p.waitForTimeout(2600); await p.keyboard.up('w');
await p.waitForTimeout(500);
const p3 = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(2)));
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/YL_B2.png'});
console.log(JSON.stringify({p1, p2, p3}));
await b.close();
