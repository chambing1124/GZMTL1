
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const logs=[]; p.on('console',m=>{ const t=m.text(); if(t.includes('yanglou')) logs.push(t.slice(0,100)); });
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=DSK&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(400);
const yb = await p.evaluate(()=>window.gzl1.current.yanglouB ?? null);
console.log('B', JSON.stringify(yb), 'logs', JSON.stringify(logs));
if (yb) {
  await p.evaluate(({yb})=>{ window.gzl1.player.teleport(yb.x, yb.z + 16, 0, 0.05); },{yb});
  await p.waitForTimeout(1600);
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/YL_BEXT.png'});
  // 上楼梯测试
  await p.evaluate(({yb})=>{ window.gzl1.player.teleport(yb.stair.x0+0.8, yb.stair.z1-0.4, 0, 0.02); },{yb});
  await p.waitForTimeout(700);
  const a = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(2)));
  await p.keyboard.down('w'); await p.waitForTimeout(3000); await p.keyboard.up('w');
  await p.waitForTimeout(500);
  const c = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(2)));
  await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/YL_B2F.png'});
  console.log(JSON.stringify({a, c, f2: yb.floors[0]}));
}
await b.close();
