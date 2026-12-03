
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=LSLY',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(2500);
const r = await p.evaluate(()=>{
  const THREE = window.__GZL1_THREE__ || null;
  const sc = window.gzl1.current.scene;
  let park=null;
  sc.traverse(o=>{ if(!park && o.name && o.name.startsWith('LSLY_') ) park=o; });
  // find the root added by buildLSLYPark: a Group whose children are the 14 nodes
  let root=null;
  sc.children.forEach(c=>{ const n=c.children?.[0]; if(n && n.name && n.name.startsWith('LSLY_')) root=c; });
  const info = { total: sc.children.length, parkNode: park? park.name : null, rootName: root? root.name : null };
  if (root) {
    info.rootPos = root.position.toArray().map(v=>+v.toFixed(2));
    info.rootScale = root.scale.toArray().map(v=>+v.toFixed(4));
    const box = new (window.gzl1.engine.constructor ? Object : Object)();
    info.childCount = root.children.length;
    info.childNames = root.children.slice(0,8).map(c=>c.name);
  }
  info.camera = window.gzl1.engine.camera ? window.gzl1.engine.camera.position.toArray().map(v=>+v.toFixed(1)) : null;
  return info;
});
console.log(JSON.stringify(r));
await b.close();
