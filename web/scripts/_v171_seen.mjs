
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
await p.evaluate(({A})=>{ window.gzl1.player.teleport(A.x, A.z + 8.5, 0, 0.02); },{A});
await p.waitForTimeout(900);
await p.evaluate(()=>window.gzl1.interactor.activate());
await p.waitForTimeout(600);
const t1 = await p.evaluate(()=>Array.from(document.querySelectorAll('.toast, .ds-toast, [class*=toast]')).map(e=>e.textContent?.trim().slice(0,60)).filter(Boolean));
// 去 B 楼
const B = await p.evaluate(()=>window.gzl1.current.yanglouB);
await p.evaluate(({B})=>{ window.gzl1.player.teleport(B.x, B.z + 8.5, 0, 0.02); },{B});
await p.waitForTimeout(1000);
await p.evaluate(()=>window.gzl1.interactor.activate());
await p.waitForTimeout(600);
const t2 = await p.evaluate(()=>Array.from(document.querySelectorAll('.toast, .ds-toast, [class*=toast]')).map(e=>e.textContent?.trim().slice(0,60)).filter(Boolean));
const seen = await p.evaluate(()=>localStorage.getItem('gzl1.yl.seen'));
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/YL_SEEN.png'});
console.log(JSON.stringify({t1, t2, seen}));
await b.close();
