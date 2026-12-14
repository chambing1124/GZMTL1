// Run with the API and Vite started. Optional SMOKE_DIR saves screenshots and JSON.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH || undefined, channel:process.env.BROWSER_PATH ? undefined : 'msedge',args:['--enable-gpu','--use-angle=d3d11']});
const dir=process.env.SMOKE_DIR || '', base=process.env.BASE_URL || 'http://127.0.0.1:5173/';
if(dir) fs.mkdirSync(dir,{recursive:true});
const out=[],errors=[];
try{
const page=await browser.newPage({viewport:{width:1200,height:675}});
page.on('pageerror',e=>errors.push(e.message));
  for (const station of (process.env.KEYS||'CJC XMK TYXL DSK LSLY XL').split(' ')){
    await page.goto(base+'?scene=stationworld&station='+station+'&start=street');
    await page.waitForFunction(()=>window.__gzl1Ready && window.gzl1.current?.id==='stationworld',null,{timeout:90000});
    await page.addStyleTag({content:'#ui{display:none!important}'});
    await page.evaluate(()=>window.gzl1.engine.setQuality('medium'));
    await page.waitForTimeout(1800);
    const timing=await page.evaluate(async()=>{
     const frames=[];
     let t=await new Promise(requestAnimationFrame);
     const end=t+4200;
     while(t<end){
       const next=await new Promise(requestAnimationFrame);
       frames.push(next-t);
       t=next;
     }
     frames.sort((a,b)=>a-b);
     const quantile=q=>Number(frames[Math.floor(q*frames.length)].toFixed(1));
     const stats=window.__gzl1Stats;
     return {frames:frames.length,p50:quantile(.5),p95:quantile(.95),p99:quantile(.99),
       dpr:window.gzl1.engine.renderer.getPixelRatio(),calls:stats?.calls,triangles:stats?.triangles};
    });
    const audit=await page.evaluate(()=>{
     const c=window.gzl1.current,p=c.ctx.player,a=c.ctx.interactor.items;
     const pos=()=>p.position.toArray().map(x=>+x.toFixed(2));
     const spawn=pos(), doors=[...a.keys()].filter(k=>/shop|stall|guide|clerk|landmark|staff|metro-entrance/.test(k));
     const routes={};
     for(const [id,it] of a) if(/^(stall-|enter-landmark|metro-entrance-1)/.test(id)){
      const g=c.streetGrid,t=it.position,field=g.field(t.x,t.z);
      const route=field && g.route(field,p.position.x,p.position.z,t,.33);
      routes[id]=route?.length??0;
     }
     const approach=[];
     for(let i=0;i<34;i++){const v=p.position.clone();v.z-=c.metroFacing*i*.3;if(c.collision.resolve(v,.32))approach.push(i)}
     const stats=window.__gzl1Stats;
     return {spawn,routes,staff:[...a.values()].filter(x=>x.kind==="talk").length,approach,doors,zone:c.zone,guide:c.guideAt,door:c.landmarkDoor,calls:stats?.calls,shops:c.stData?.shops?.map(s=>s.id)};
    });
    console.log(station,audit.routes,audit.staff,audit.approach);
    if(dir) await page.screenshot({path:dir+'/'+station+'-entry.png'});
    // Optional fixed-position street panoramas. Restore the entry view before exercising the landmark.
    if (dir && process.env.PANORAMA === '1') {
      const view=await page.evaluate(()=>{
        const {player:p,engine}=window.gzl1;
        const gl=engine.renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info');
        return {yaw:p.yaw,pitch:p.pitch,renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown'};
      });
      console.log(station,view.renderer);
      for (const [name,yaw] of [['street',-Math.PI/2],['corner',view.yaw+.74],['restore',view.yaw]]) {
        await page.evaluate(([yaw,pitch])=>{
          const p=window.gzl1.player;
          p.yaw=yaw; p.pitch=pitch; p.syncView();
        },[yaw,name==='restore'?view.pitch:-.035]);
        await page.waitForTimeout(330);
        if(name!=='restore') await page.screenshot({path:dir+'/'+station+'-'+name+'.png'});
      }
    }
    const inside=await page.evaluate(()=>{
     const c=window.gzl1.current,p=c.ctx.player,a=c.ctx.interactor.items;
     a.get('enter-landmark')?.onActivate();
     return {pos:p.position.toArray(),dist:c.guideAt?.distanceTo(p.position)};
    });
    await page.waitForTimeout(800);
    if(dir) await page.screenshot({path:dir+'/'+station+'-inside.png'});
    const back=await page.evaluate(()=>{
     const c=window.gzl1.current,p=c.ctx.player,a=c.ctx.interactor.items;
     a.get('leave-landmark')?.onActivate();
     const exit=p.position.toArray();
     const target=a.get('metro-entrance-1').position;
     const grid=c.streetGrid, field=grid.field(target.x,target.z);
     const route=field && grid.route(field,p.position.x,p.position.z,target,.33);
     a.get('metro-entrance-1')?.onActivate();
     return {exit,route:route?.length??0,zone:c.zone,y:p.position.y};
    });
    console.log(station,JSON.stringify({inside,back}));
    assert.equal(audit.zone,'street');
    assert.equal(Object.keys(audit.routes).length,5);
    assert.ok(Object.values(audit.routes).every(n=>n>0),station+' unreachable route');
    assert.ok(audit.staff>=1,station+' missing staff');
    assert.deepEqual(audit.approach,[]);
    assert.ok(inside.dist<2.8,station+' guide or clerk out of reach');
    assert.ok(back.route>0,station+' missing return route');
    assert.equal(back.zone,'station');
    assert.equal(back.y,-5);
    assert.deepEqual(errors,[]);
    out.push({station,timing,audit,inside,back});
    if(dir) fs.writeFileSync(dir+'/streets.json',JSON.stringify(out,null,2));
  }
}finally{await browser.close()}
