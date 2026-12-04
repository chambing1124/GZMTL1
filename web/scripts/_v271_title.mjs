
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:900,height:520}});
const env=[]; const bad=[];
p.on('response', r=>{ const u=r.url(); if(/\.hdr$/.test(u)||/title\.jpg/.test(u)) env.push(r.status()+' '+u.slice(-42)); if(r.status()>=400) bad.push(r.status()+' '+u.slice(-46)); });
await p.goto('http://127.0.0.1:5178/?lang=zh',{waitUntil:'load',timeout:90000});
await p.waitForTimeout(7000);
console.log('hdr/title:', JSON.stringify(env));
console.log('404s:', JSON.stringify(bad.slice(0,6)));
const q = await p.evaluate(()=>window.gzl1?.engine?.quality ?? null);
console.log('quality:', q);
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/TITLE_OK.png'});
await b.close();
