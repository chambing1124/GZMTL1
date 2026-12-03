
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=TYXL&start=station',{waitUntil:'load',timeout:180000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:240000});
await p.waitForTimeout(4000);
const info = await p.evaluate(()=>{
  const c = window.gzl1.current, pl = window.gzl1.player;
  const ox = c.origin.x, oz = c.origin.z;
  // 沿 z 方向采样地面高度
  const samples = [];
  for (let dz = -40; dz <= 40; dz += 4) {
    samples.push([dz, +pl.heightAt(ox, oz + dz).toFixed(2)]);
  }
  // 扶梯组的世界包围盒
  let esc = null;
  c.scene.traverse((o)=>{ if(!esc && /StairEscalator/i.test(o.name)) esc = o; });
  let bb = null;
  if (esc) {
    const box = new (window.THREE ? window.THREE.Box3 : Object)();
  }
  return { origin:[ox,oz], zone:c.zone, playerY:+pl.position.y.toFixed(2), samples };
});
console.log(JSON.stringify(info));
await b.close();
