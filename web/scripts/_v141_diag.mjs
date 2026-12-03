
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=XMK&start=street',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(2500);
const r = await p.evaluate(async ()=>{
  const res = await fetch('/assets/export/landmarks/Guangxiao_Door_L.glb');
  const buf = await res.arrayBuffer();
  return { status: res.status, bytes: buf.byteLength, innerAt: window.gzl1.current.gxInnerAt ?? null, doorAt: window.gzl1.current.gxDoorAt ?? null, hasDoors: !!window.gzl1.current.gxDoors };
});
console.log(JSON.stringify(r));
await b.close();
