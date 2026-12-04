
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:900,height:520}});
const bad=[]; const hdr=[]; 
p.on('response', r=>{ const u=r.url(); if(/\.hdr$/.test(u)||/title\.jpg/.test(u)) hdr.push(r.status()+' '+u.slice(-46)); if(r.status()>=400) bad.push(r.status()+' '+u.slice(-50)); });
await p.goto('http://127.0.0.1:5178/?lang=zh',{waitUntil:'load',timeout:90000});
await p.waitForTimeout(6000);
console.log('hdr/title:', JSON.stringify(hdr));
console.log('bad:', JSON.stringify(bad.slice(0,6)));
console.log('quality:', await p.evaluate(()=>window.gzl1?.engine?.quality ?? null));
await b.close();
