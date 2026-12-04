
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist','--proxy-server=http://127.0.0.1:9244']});
const p=await b.newPage({viewport:{width:1100,height:620}});
const fails=[]; p.on('response', r => { if (r.status() >= 400) fails.push(r.status()+' '+r.url().slice(-70)); });
await p.goto('https://chambing1124.github.io/GZMTL1/?lang=zh&scene=stationworld&station=TYXL&start=street',{waitUntil:'load',timeout:120000});
try { await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:150000}); } catch { console.log('ready timeout'); }
await p.waitForTimeout(4000);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1?.engine?.start?.();}).catch(()=>{});
await p.waitForTimeout(2500);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/PAGES_LIVE.png'});
console.log('ready:', await p.evaluate(()=>window.__gzl1Ready===true).catch(()=>false));
console.log('404s:', JSON.stringify(fails.slice(0,8)));
await b.close();
