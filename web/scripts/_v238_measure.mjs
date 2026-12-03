
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=CJC&start=station',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4000);
const info = await p.evaluate(()=>{
  const c = window.gzl1.current, pl = window.gzl1.player;
  const o = c.origin;
  const out = { origin:[o.x,o.y,o.z], deckY: c.deckY, groundStation: c.groundStation, playerY:+pl.position.y.toFixed(2) };
  // 沿 x 与 z 采样地面高度
  const sxx = [], szz = [];
  for (let dx=-40; dx<=40; dx+=8) sxx.push([dx, +pl.heightAt(o.x+dx, o.z).toFixed(2)]);
  for (let dz=-40; dz<=40; dz+=8) szz.push([dz, +pl.heightAt(o.x, o.z+dz).toFixed(2)]);
  out.sampleX = sxx; out.sampleZ = szz;
  // 关键组的世界 y 范围
  const groups = {};
  c.scene.traverse((n)=>{
    const nm = n.name || '';
    if (/Escalator|Stair|Concourse|PlatformSlab|KIT_|PSD/i.test(nm) && n.isMesh) {
      const key = nm.replace(/[_.]\d+$/,'').slice(0,20);
      const v = new (n.position.constructor)(); n.getWorldPosition(v);
      if (!groups[key]) groups[key] = [Math.round(v.y*10)/10, 1];
      else groups[key][1]++;
    }
  });
  out.groups = Object.entries(groups).slice(0,14);
  return out;
});
console.log(JSON.stringify(info));
await b.close();
