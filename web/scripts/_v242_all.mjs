
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const out=[];
for (const st of ['XMK','LSLY','DSK','XL']) {
  await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station='+st+'&start=street',{waitUntil:'load',timeout:180000});
  await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
  await p.waitForTimeout(3000);
  const r = await p.evaluate(()=>{
    const c = window.gzl1.current, pl = window.gzl1.player, o = c.origin;
    const vals = [];
    for (const dz of [-30,-15,0,15,30]) for (const dx of [-30,-10,0,10,20,40]) vals.push(+pl.heightAt(o.x+dx, o.z+dz).toFixed(2));
    const holes = vals.filter(v=>v!==0.18 && v!==0.45 && v> -1 && v<0.17).length;
    return { station: c.station, deck: c.deckY, ground: c.groundStation, uniq: [...new Set(vals)].sort((a,b)=>a-b).slice(0,6), odd: holes };
  });
  out.push(r);
}
console.log(JSON.stringify(out));
await b.close();
