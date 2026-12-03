
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=LSLY&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3200);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(500);

// 1) 穿牌楼测试：站在门口南侧，向前走 3 秒
await p.evaluate(()=>{ window.gzl1.player.teleport(221.5, -12, 0, 0); });
await p.waitForTimeout(800);
const before = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(1)));
await p.evaluate(()=>window.gzl1.input.setKey?.('KeyW', true));
await p.keyboard.down('w');
await p.waitForTimeout(2500);
await p.keyboard.up('w');
await p.waitForTimeout(400);
const after = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(1)));
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/LSLY_F1_gate.png'});

// 2) 地铁口新位置
await p.evaluate(()=>{ window.gzl1.player.teleport(326, 10, Math.PI, 0); });
await p.waitForTimeout(1500);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/LSLY_F2_metro.png'});
console.log(JSON.stringify({before, after}));
await b.close();
