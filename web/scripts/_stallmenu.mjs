import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});const p=await b.newPage({viewport:{width:1000,height:700}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=CJC&start=street',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
await p.evaluate(()=>{const i=[...window.gzl1.interactor.items.values()].find(i=>i.id==='stall-CJC-S2');i?.onActivate();});await p.waitForTimeout(1200);
const d=await p.evaluate(()=>({menu:!!document.querySelector('.menu-list'),text:(document.querySelector('.modal')?.textContent||'').slice(0,400),coins:window.gzl1.wallet?.coins?.()}));console.log(JSON.stringify(d));console.log(errs.slice(0,3));await b.close();
