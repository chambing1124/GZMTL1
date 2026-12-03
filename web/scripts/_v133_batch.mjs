
import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const rows=[];
for (const key of ["CJC","XMK","DSK","TYXL","LSLY","XL"]) {
  const p=await b.newPage({viewport:{width:1280,height:720}});
  let row={key};
  try {
    await p.goto('http://127.0.0.1:5178/?lang=zh&scene=stationworld&station='+key+'&start=street',{waitUntil:'load',timeout:120000});
    await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:180000});
    await p.waitForTimeout(2600);
    await p.evaluate(()=>{document.querySelector('.paused')?.classList.remove('visible'); window.gzl1.engine.start();});
    await p.waitForTimeout(400);
    const lm = await p.evaluate(()=>window.gzl1.current.landmarkAt?.toArray?.() ?? null);
    row.lm = lm ? lm.map(v=>+v.toFixed(1)) : null;
    if (lm) {
      // 讲解员在 (lm.x+3.2, lm.z+2.6)，站到它南侧 1.6m
      await p.evaluate(({lm})=>{ window.gzl1.player.teleport(lm[0]+3.2, lm[2]+4.2, 0.1, 0.0); },{lm});
      await p.waitForTimeout(2000);
      row.focus = await p.evaluate(()=>window.gzl1.interactor.focused?.id ?? null);
      row.pos = await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(1)));
      if (row.focus) { await p.evaluate(()=>window.gzl1.interactor.activate()); await p.waitForTimeout(500); }
      if (key === 'CJC' || key === 'XMK') await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/BATCH_'+key+'.png'});
    }
  } catch(e) { row.err = String(e).slice(0,80); }
  rows.push(row);
  await p.close();
}
console.log(JSON.stringify(rows));
await b.close();
