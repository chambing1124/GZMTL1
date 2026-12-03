
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const keys = process.argv.slice(2);
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const results=[];
for (const key of keys) {
  const p=await b.newPage({viewport:{width:1280,height:720}});
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  try {
    await p.goto('http://127.0.0.1:5178/?lang=zh&scene=platform&station='+key+'&arrival=escalator',{waitUntil:'load',timeout:90000});
    await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:150000});
    await p.waitForTimeout(900);
    const info = await p.evaluate(()=>{
      const s = window.gzl1.current.scene;
      const sh = s.getObjectByName('upper shaft');
      // collect meshes whose world bbox crosses the column above the escalator (x 8..12, z 0..3, y 2.4..9)
      let B3=null, V3=null;
      s.traverse(o=>{ if(!B3 && o.isMesh && o.geometry && o.geometry.boundingBox) { B3=o.geometry.boundingBox.constructor; V3=o.position.constructor; } });
      let hits=[];
      if (B3 && V3) {
        const col = new B3(new V3(8,2.4,0), new V3(12,9,3));
        s.traverse(o=>{
          if(!o.isMesh||!o.geometry) return;
          o.geometry.computeBoundingBox?.();
          const bb=o.geometry.boundingBox; if(!bb) return;
          o.updateWorldMatrix(true,false);
          const wb=bb.clone().applyMatrix4(o.matrixWorld);
          if (wb.intersectsBox(col)) hits.push({n:o.name||'', c:o.material&&o.material.color?'#'+o.material.color.getHexString():null, y:[+wb.min.y.toFixed(2),+wb.max.y.toFixed(2)]});
        });
      }
      hits.sort((a,b)=>a.y[0]-b.y[0]);
      return { id: window.gzl1.current?.id, ground: !!window.gzl1.current?.groundStation, shaftKids: sh? sh.children.map(o=>o.type):null, hitCount: hits.length, hits: hits.slice(0,6), pos: window.gzl1.player.position.toArray().map(v=>+v.toFixed(1)) };
    });
    await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
    await p.evaluate(()=>{const pl=window.gzl1.player; pl.teleport(5.6,1.4,-Math.PI/2,0.22); pl.position.y=0.05;});
    await p.waitForTimeout(900);
    await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/ST_'+key+'.png'});
    results.push({key, ...info, errs: errs.slice(0,2)});
  } catch(e) {
    results.push({key, error: String(e).slice(0,200), errs: errs.slice(0,2)});
  }
  await p.close();
}
console.log(JSON.stringify(results));
await b.close();
