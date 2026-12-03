import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});const p=await b.newPage({viewport:{width:1000,height:700}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=CJC&start=street',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await p.evaluate(()=>{const i=[...window.gzl1.interactor.items.values()].find(i=>i.id==='stall-CJC-S2');i?.onActivate();});await p.waitForTimeout(1000);
const before=await p.evaluate(()=>(document.querySelector('.order-bar .fine')?.textContent||''));console.log('before',before);
await p.locator('.menu-item .qty button').last().click();await p.waitForTimeout(200);await p.locator('.order-bar button.btn.primary').click();await p.waitForTimeout(1000);
const after=await p.evaluate(()=>({receipt:!!document.querySelector('.receipt'),text:(document.querySelector('.modal')?.textContent||'').slice(0,400)}));console.log(JSON.stringify(after));console.log(errs.slice(0,3));await b.close();
