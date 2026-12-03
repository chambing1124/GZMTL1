
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});
await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station=XMK',{waitUntil:'load',timeout:120000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
await p.waitForTimeout(1800);
await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
await p.evaluate(()=>{const pl=window.gzl1.player; pl.teleport(118,-50.5,1.35,0.02); pl.position.y=1.7;});
await p.waitForTimeout(1200);
const out = await p.evaluate(()=>{
  const T = window.__THREE__; const c = window.gzl1.current; const cam = window.gzl1.player.camera;
  const rc = new T.Raycaster();
  const res = [];
  for (const [nx, ny] of [[-0.24,0.01],[-0.22,0.05],[-0.26,-0.02],[-0.20,0.02]]) {
    rc.setFromCamera(new T.Vector2(nx, ny), cam);
    const hits = rc.intersectObjects(c.scene.children, true).filter(h=>h.object.visible);
    if (hits[0]) {
      const o = hits[0].object; const m = o.material;
      res.push({ d:+hits[0].distance.toFixed(1), n:o.name||'', col:m&&m.color?'#'+m.color.getHexString():'', pos:o.getWorldPosition(new T.Vector3()).toArray().map(v=>+v.toFixed(1)), geo:o.geometry?.type });
    }
  }
  return res;
});
console.log(JSON.stringify(out));
await b.close();
