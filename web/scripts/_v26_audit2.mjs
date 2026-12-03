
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
      let B3=null, V3=null;
      s.traverse(o=>{ if(!B3 && o.isMesh && o.geometry && o.geometry.boundingBox) { B3=o.geometry.boundingBox.constructor; V3=o.position.constructor; } });
      const slabHits=[];
      if (B3 && V3) {
        // exactly where the old cap sat: 14x7 centred on the origin at y=5.1
        const slab = new B3(new V3(-7.2,4.55,3.6), new V3(7.2,5.65,-3.6));
        s.traverse(o=>{
          if(!o.isMesh||!o.geometry) return;
          o.geometry.computeBoundingBox?.();
          const bb=o.geometry.boundingBox; if(!bb) return;
          o.updateWorldMatrix(true,false);
          const wb=bb.clone().applyMatrix4(o.matrixWorld);
          if (!wb.intersectsBox(slab)) return;
          const sz = wb.getSize(new V3());
          slabHits.push({n:o.name||'', c:o.material&&o.material.color?'#'+o.material.color.getHexString():null, y:[+wb.min.y.toFixed(2),+wb.max.y.toFixed(2)], sz:[+sz.x.toFixed(1),+sz.y.toFixed(1),+sz.z.toFixed(1)]});
        });
      }
      return { id: window.gzl1.current?.id, ground: !!window.gzl1.current?.groundStation, shaft: sh? sh.children.map(o=>o.type):null, slabHits };
    });
    await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
    await p.evaluate(()=>{const pl=window.gzl1.player; pl.teleport(4.8,1.4,-Math.PI/2,0.22); pl.position.y=0.05;});
    await p.waitForTimeout(900);
    await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/ST_'+key+'.png'});
    results.push({key, ...info, errs: errs.slice(0,2)});
  } catch(e) {
    results.push({key, error: String(e).slice(0,160), errs: errs.slice(0,2)});
  }
  await p.close();
}
console.log(JSON.stringify(results));
await b.close();
