
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=DSK&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(3000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.waitForTimeout(400);
const B = await p.evaluate(()=>window.gzl1.current.yanglouB);
const A = await p.evaluate(()=>window.gzl1.current.yanglouA);
// B 楼正面：站在 A 与 B 之间朝 +Z 看 B
await p.evaluate(({B})=>{ window.gzl1.player.teleport(B.x, B.z - 20, Math.PI, 0.16); },{B});
await p.waitForTimeout(1700);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/YL_B_OK.png'});
// A 楼门前：看导览提示
await p.evaluate(({A})=>{ window.gzl1.player.teleport(A.x, A.z + 8.5, 0, 0.02); },{A});
await p.waitForTimeout(1600);
const f = await p.evaluate(()=>window.gzl1.interactor.focused?.id ?? null);
await p.evaluate(()=>window.gzl1.interactor.activate());
await p.waitForTimeout(700);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/YL_GUIDE.png'});
console.log(JSON.stringify({f}));
await b.close();
