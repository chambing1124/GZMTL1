// Compare shin, chest and head height render slices to static contacts. Flags include low rails, NPCs and props; inspect before changing geometry.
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

  const results=[];
  for(const zone of ['street','gallery']){
    if(zone==='gallery'){
      await page.evaluate(()=>window.gzl1.current.ctx.interactor.items.get('enter-landmark').onActivate());
      await page.waitForTimeout(450);
    }
    results.push(await page.evaluate(()=>{
      const {current:c,player:p}=window.gzl1;
      const col=c.collision, {x,y,z}=p.position;
      const rays=48, range=14;
      const hits=Array.from({length:rays},()=>({visual:range,wall:range,label:''}));
      function project(ax,az,bx,bz,kind,label=''){
        if(Math.max(ax,bx)<x-range||Math.min(ax,bx)>x+range||Math.max(az,bz)<z-range||Math.min(az,bz)>z+range)return;
        const dx=bx-ax,dz=bz-az;
        for(let i=0;i<rays;i++){
          const u=Math.cos(i*2*Math.PI/rays),v=Math.sin(i*2*Math.PI/rays);
          const det=u*dz-v*dx;if(Math.abs(det)<1e-8)continue;
          const r=((ax-x)*dz-(az-z)*dx)/det,t=((ax-x)*v-(az-z)*u)/det;
          if(t>=0&&t<=1&&r>=0&&r<hits[i][kind]){
            hits[i][kind]=r;
            if(kind==='visual')hits[i].label=label; else hits[i].contact=label;
          }
        }
      }
      for(const s of col.segments())if(s.enabled!==false&&(s.y0??-Infinity)<y+1.75&&(s.y1??Infinity)>y)
        project(s.ax,s.az,s.bx,s.bz,'wall',s);
      for(const d of col.discs())if((d.y0??-Infinity)<y+1.75&&(d.y1??Infinity)>y)
        for(let i=0;i<12;i++){
          const a=i*Math.PI/6,b=a+Math.PI/6;
          project(d.x+d.r*Math.cos(a),d.z+d.r*Math.sin(a),d.x+d.r*Math.cos(b),d.z+d.r*Math.sin(b),'wall');
        }
      const levels=[y+.47,y+1.12,y+1.66], pts=[p.position.clone(),p.position.clone(),p.position.clone()];
      c.scene.traverseVisible(m=>{
        if(!m.isMesh||m.isSkinnedMesh||m.isInstancedMesh||m.material?.opacity<.2)return;
        const g=m.geometry,pos=g.attributes.position,idx=g.index;
        if(!pos)return;
        for(let i=0;i<(idx?.count??pos.count);i+=3){
          for(let j=0;j<3;j++)pts[j].fromBufferAttribute(pos,idx?idx.getX(i+j):i+j).applyMatrix4(m.matrixWorld);
          for (const h of levels) {
          if((pts[0].y<h)===(pts[1].y<h)&&(pts[1].y<h)===(pts[2].y<h))continue;
          const cut=[];
          for(let j=0;j<3;j++){
            const a=pts[j],b=pts[(j+1)%3];
            if((a.y<h)===(b.y<h))continue;
            const t=(h-a.y)/(b.y-a.y);
            cut.push(a.x+t*(b.x-a.x),a.z+t*(b.z-a.z));
          }
          project(...cut,'visual',m.name||m.material?.name||m.geometry.type);
          }
        }
      });
      const summary=hits.map(({visual,wall,label},i)=>[i,+visual.toFixed(2),+wall.toFixed(2),label]);
      return {at:[x,y,z],contacts:hits.map(r=>r.contact),suspectedOpen:summary.filter(a=>a[2]-a[1]>.72),suspectedBlocked:summary.filter(a=>a[1]-a[2]>.72),summary};
    }));
  }
  rows.push({key,street:results[0],gallery:results[1]});
  console.log(key,results.map(r=>[r.suspectedOpen.length,r.suspectedBlocked.length]));
  fs.writeFileSync(dir+'/probe.json',JSON.stringify({rows,errors},null,2));
 }
}finally{await browser.close()}
if(errors.length)process.exitCode=1;
