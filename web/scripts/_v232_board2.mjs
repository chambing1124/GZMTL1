
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=TYXL&start=station',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4000);
const ids = await p.evaluate(()=>window.gzl1.interactor.list().map(i=>i.id).filter(x=>/train-board/.test(x)));
console.log('上车交互点:', JSON.stringify(ids));
const labels = await p.evaluate(()=>window.gzl1.interactor.list().filter(i=>/train-board2/.test(i.id)).map(i=>[i.id,i.label,+i.x.toFixed(0),+i.z.toFixed(0)]));
console.log('对向车门:', JSON.stringify(labels));
await b.close();
