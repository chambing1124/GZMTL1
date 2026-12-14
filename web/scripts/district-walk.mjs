// Real FPController inputs and collision at 60 Hz, accelerated independently of rendering.
import {chromium} from 'playwright-core';
import fs from 'node:fs';
const base=process.env.BASE_URL || 'http://127.0.0.1:5173/';
const dir=process.env.SMOKE_DIR || '.dream-loop/walk';
fs.mkdirSync(dir,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH || undefined, channel:process.env.BROWSER_PATH ? undefined : 'msedge',args:['--enable-gpu','--use-angle=d3d11']});
const rows=[],errors=[];
try {
 const page=await browser.newPage({viewport:{width:1324,height:736}});
 page.on('pageerror',e=>errors.push(e.message));
 await page.routeWebSocket('**/*',ws=>ws.close());
 for(const key of (process.env.KEYS || 'XMK LSLY CJC DSK XL TYXL').split(' ')){
  await page.goto(base+'?scene=stationworld&start=street&station='+key);
  await page.waitForFunction(()=>window.__gzl1Ready && window.gzl1.current?.id==='stationworld',null,{timeout:95000});
  await page.addStyleTag({content:'#ui{display:none!important}'});
  await page.evaluate(()=>window.gzl1.engine.setQuality('medium'));
  await page.waitForTimeout(1300);
  await page.screenshot({path:dir+'/'+key+'-entry.png'});
  const row=await page.evaluate(()=>{
    const {current:c,player:p,input,engine}=window.gzl1, grid=c.streetGrid, interact=c.ctx.interactor;
    const items=interact.all(), steps=[], xy=()=>[p.position.x,p.position.z].map(x=>+x.toFixed(2));
    const start=xy(), prev=input.axes;
    let throttle=0, time=performance.now()/1000;
    p.enabled=true;
    input.axes=()=>({x:0,y:throttle,run:false});
    function walk(id,activate=false){
      const it=items.find(i=>i.id===id);
      if(!it) return steps.push({id,error:'missing'});
      const t=it.position, field=grid.field(t.x,t.z), path=field && grid.route(field,...xy(),t,.35);
      const record={id,path,from:xy(),metres:0};
      if(id==='leave-landmark' && !path && grid.sees(xy(),[t.x,t.z],.32)) throw Error('Indoor routing missing');
      steps.push(record);
      let index=1,stuck=0;
      for(let k=0;k<16000;k++){
        const [x,z]=xy(), distance=Math.hypot(t.x-x,t.z-z);
        const face=(a,b)=>{p.yaw=Math.atan2(x-a,z-b);p.syncView();};
        if(distance<it.radius-.15){
          face(t.x,t.z);
          interact.update(engine.camera,p.position);
          if(interact.focused===it) {
            record.end=xy();
            if(activate)record.active=interact.activate();
            return;
          }
        }
        if(!path || index>=path.length || stuck>180)break;
        const [a,b]=path[index], d=Math.hypot(a-x,b-z);
        if(d<.16){index++;continue;}
        face(a,b);
        throttle=Math.min(1,d*1.7);
        const {x:oldX,z:oldZ,y:feet}=p.position;
        c.update(1/60,time+=1/60);
        if(c.collision.crosses(oldX,oldZ,p.position.x,p.position.z,0,feet)){
          record.error='crossed wall or post';
          record.crossing=[oldX,oldZ,p.position.x,p.position.z];
          return;
        }
        if(p.position.y < -0.1){record.error='below pavement';record.y=p.position.y;return;}
        if(k%60===0) (record.trace??=[]).push(xy());
        const moved=Math.hypot(p.position.x-oldX,p.position.z-oldZ);
        record.metres+=moved;
        stuck=moved<.009?stuck+1:0;
      }
      record.error='blocked';record.end=xy();record.next=path?.[index];record.focus=interact.focused?.id;
      record.y=p.position.y;
      const [x,z]=xy();
      record.walls=c.collision.segments().filter(s=>Math.min(s.ax,s.bx)<x+1&&Math.max(s.ax,s.bx)>x-1&&Math.min(s.az,s.bz)<z+1&&Math.max(s.az,s.bz)>z-1).slice(0,5);
      record.posts=c.collision.discs().filter(d=>Math.hypot(d.x-x,d.z-z)<d.r+1);
    }
    for(const i of items.filter(i=>i.id.startsWith('stall-')))walk(i.id);
    walk('enter-landmark',true);
    const inside=c.guideAt?.distanceTo(p.position)<3;
    if(inside){
      interact.update(engine.camera,p.position);
      const guide=interact.focused?.id;
      if(!guide?.match(/guide|clerk/))steps.push({id:'guide',error:guide||'missing'});
      walk('leave-landmark',true);
    }
    walk('metro-entrance-1',true);
    input.axes=prev;
    return {station:c.station,start,steps,inside,zone:c.zone};
  });
  rows.push(row);
  console.log(key,row.zone,row.steps.map(s=>s.id+' '+(s.error||Math.round(s.metres))).join(' / '));
  fs.writeFileSync(dir+'/walk.json',JSON.stringify({rows,errors},null,2));
 }
}finally{await browser.close()}
if(errors.length || rows.some(r=>r.zone!=='station'||!r.inside||r.steps.some(s=>s.error)))process.exitCode=1;
