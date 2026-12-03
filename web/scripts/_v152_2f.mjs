
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=DSK&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(400);
const yl = await p.evaluate(()=>window.gzl1.current.yanglouA);
// 直接放到二层（模拟已上楼），看向室内
await p.evaluate(({yl})=>{ const pl=window.gzl1.player; pl.teleport(yl.x + 1.5, yl.z - 1.0, 0, 0.02); pl.position.y = yl.floors[0]; },{yl});
await p.waitForTimeout(1500);
const pos = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(2)));
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/YL_2F.png'});
// 走两步看是否稳在二层
await p.keyboard.down('w'); await p.waitForTimeout(900); await p.keyboard.up('w');
await p.waitForTimeout(400);
const pos2 = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(2)));
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/YL_2Fb.png'});
console.log(JSON.stringify({pos, pos2, f2: yl.floors[0]}));
await b.close();
