
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const logs=[]; p.on('console',m=>{ const t=m.text(); if(t.includes('yl-npc')||t.includes('yanglou')) logs.push(t.slice(0,90)); });
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=DSK&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(400);
// 站 A 楼前看 NPC（NPC 在 x-2.8, z-9.6，所以站远一点朝 +Z）
await p.evaluate(()=>{ window.gzl1.player.teleport(136.5, 14.0, Math.PI, 0.06); });
await p.waitForTimeout(1700);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/YL_NPC_A.png'});
// B 楼前
await p.evaluate(()=>{ window.gzl1.player.teleport(142.0, 36.5, Math.PI, 0.06); });
await p.waitForTimeout(1600);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/YL_NPC_B.png'});
console.log(JSON.stringify({logs}));
await b.close();
