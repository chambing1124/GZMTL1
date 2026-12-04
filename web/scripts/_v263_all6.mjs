
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:800,height:460}});
const out=[];
for (const s of ["CJC","XMK","LSLY","DSK","XL","TYXL"]) {
  await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station='+s+'&start=station',{waitUntil:'load',timeout:60000});
  await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:80000});
  await p.waitForTimeout(900);
  const r = await p.evaluate(()=>{
    const c = window.gzl1.current;
    return { st: c.station, ox: Math.round(c.origin.x), oz: Math.round(c.origin.z),
      lm: c.landmarkAt ? [Math.round(c.landmarkAt.x), Math.round(c.landmarkAt.z)] : null,
      esc: window.gzl1.interactor.list().filter(i=>/escalator/.test(i.id)).map(i=>i.id) };
  });
  out.push(r);
}
console.log(JSON.stringify(out));
await b.close();
