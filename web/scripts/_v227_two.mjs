
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=TYXL&start=station',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4000);
const t0 = await p.evaluate(()=>({cd2:+window.gzl1.current.trainCountdown2.toFixed(1), st2:window.gzl1.current.trainState2}));
// 把第二列车倒计时压到 3 秒，观察进站
await p.evaluate(()=>{ window.gzl1.current.trainCountdown2 = 3; });
await p.evaluate(()=>{ const o = window.gzl1.current.origin; window.gzl1.player.teleport(o.x - 30, o.z + 19, Math.PI, 0.02); });
await p.waitForTimeout(12000);
const t1 = await p.evaluate(()=>({cd2:+window.gzl1.current.trainCountdown2.toFixed(1), st2:window.gzl1.current.trainState2, vis2:!!window.gzl1.current.carGroup2?.visible}));
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/CHAIN_TWO_TRAINS.png'});
console.log(JSON.stringify({t0,t1}));
await b.close();
