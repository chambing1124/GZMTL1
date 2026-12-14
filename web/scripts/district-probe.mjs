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

  const perimeter=await page.evaluate(()=>{
    const c=window.gzl1.current,col=c.collision,misses=[];
    let checked=0;
    const box=(x,z,w,d)=>{
      for(const side of [-1,1])for(const u of [-.36,0,.36]){
        const a=x+w*u,b=z+d*u,fx=x+side*w/2,fz=z+side*d/2;
        checked+=2;
        if(!col.crosses(a,fz-.22,a,fz+.22,.01,.18))misses.push([a,fz]);
        if(!col.crosses(fx-.22,b,fx+.22,b,.01,.18))misses.push([fx,b]);
      }
    };
    if(c.station==='XL'){
      const sx=c.streetExitX+40,ez=c.origin.z;
      for(const side of [-1,1])for(let i=0;i<6;i++)box(sx+side*118,ez-38-i*34,14,24);
      for(let i=0;i<7;i++)box(sx-96+i*32,ez-242,22,16);
    }
    return {checked,misses};
  });
  if(perimeter.misses.length)errors.push({key,perimeter});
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
      const hits=Array.from({length:rays},()=>({visual:range,wall:range,label:'',level:null}));
      function project(ax,az,bx,bz,kind,label='',level=null,span=null){
        if(Math.max(ax,bx)<x-range||Math.min(ax,bx)>x+range||Math.max(az,bz)<z-range||Math.min(az,bz)>z+range)return;
        const dx=bx-ax,dz=bz-az;
        for(let i=0;i<rays;i++){
          const u=Math.cos(i*2*Math.PI/rays),v=Math.sin(i*2*Math.PI/rays);
          const det=u*dz-v*dx;if(Math.abs(det)<1e-8)continue;
          const r=((ax-x)*dz-(az-z)*dx)/det,t=((ax-x)*v-(az-z)*u)/det;
          if(t>=0&&t<=1&&r>=0&&r<hits[i][kind]){
            hits[i][kind]=r;
            if(kind==='visual'){hits[i].label=label;hits[i].level=level;hits[i].span=span;} else hits[i].contact=label;
          }
        }
      }
      for(const s of col.segments())if(s.enabled!==false&&(s.y0??-Infinity)<y+1.75&&(s.y1??Infinity)>y+.05)
        project(s.ax,s.az,s.bx,s.bz,'wall',s);
      for(const d of col.discs())if((d.y0??-Infinity)<y+1.75&&(d.y1??Infinity)>y+.05)
        for(let i=0;i<12;i++){
          const a=i*Math.PI/6,b=a+Math.PI/6;
          project(d.x+d.r*Math.cos(a),d.z+d.r*Math.sin(a),d.x+d.r*Math.cos(b),d.z+d.r*Math.sin(b),'wall');
        }
      const levels=[y+.23,y+.47,y+1.12,y+1.66], pts=[p.position.clone(),p.position.clone(),p.position.clone()];
      c.scene.traverseVisible(m=>{
        if(!m.isMesh||m.isSkinnedMesh||m.material?.opacity<.2)return;
        const g=m.geometry,pos=g.attributes.position,idx=g.index;
        if(!pos)return;
        g.boundingSphere ?? g.computeBoundingSphere();
        const transform=m.matrixWorld.clone(), bounds=g.boundingSphere.clone();
        for(let instance=0;instance<(m.isInstancedMesh?m.count:1);instance++){
          if(m.isInstancedMesh){
            m.getMatrixAt(instance,transform);
            transform.premultiply(m.matrixWorld);
          }
          bounds.copy(g.boundingSphere).applyMatrix4(transform);
          if(Math.hypot(bounds.center.x-x,bounds.center.z-z)>range+bounds.radius ||
             bounds.center.y-bounds.radius>levels[levels.length-1] || bounds.center.y+bounds.radius<levels[0])continue;
        for(let i=0;i<(idx?.count??pos.count);i+=3){
          for(let j=0;j<3;j++)pts[j].fromBufferAttribute(pos,idx?idx.getX(i+j):i+j).applyMatrix4(transform);
          for (const h of levels) {
          if((pts[0].y<h)===(pts[1].y<h)&&(pts[1].y<h)===(pts[2].y<h))continue;
          const cut=[];
          for(let j=0;j<3;j++){
            const a=pts[j],b=pts[(j+1)%3];
            if((a.y<h)===(b.y<h))continue;
            const t=(h-a.y)/(b.y-a.y);
            cut.push(a.x+t*(b.x-a.x),a.z+t*(b.z-a.z));
          }
          project(...cut,'visual',m.name||m.material?.name||m.geometry.type,h-y,[Math.min(...pts.map(q=>q.y))-y,Math.max(...pts.map(q=>q.y))-y]);
          }
        }
        }
      });
      const summary=hits.map(({visual,wall,label},i)=>[i,+visual.toFixed(2),+wall.toFixed(2),label]);
      // Distinguish a line-of-sight discrepancy from one a player-width body can reach.
      // Stop at the first physical contact so wall sliding cannot bias the ray direction.
      const reachable=hits.flatMap(({visual,label,level,span},i)=>{
        if(visual>=range-.35)return [];
        const q=p.position.clone(),angle=i*2*Math.PI/rays;
        for(let d=.045;d<=visual+.32;d+=.045){
          const ox=q.x,oz=q.z;
          q.x=x+Math.cos(angle)*d;q.z=z+Math.sin(angle)*d;
          if(col.crosses(ox,oz,q.x,q.z,.3,q.y,1.75))return [];
          q.y=p.heightAt(q.x,q.z,q.y);
          if(col.resolve(q,.3,1.75))return [];
        }
        return [{ray:i,label,level,span,foot:q.y-y,x:x+Math.cos(angle)*visual,z:z+Math.sin(angle)*visual}];
      });
      return {at:[x,y,z],reachable,contacts:hits.map(r=>r.contact),suspectedOpen:summary.filter(a=>a[2]-a[1]>.72),suspectedBlocked:summary.filter(a=>a[1]-a[2]>.72),summary};
    }));
  }
  rows.push({key,perimeter,street:results[0],gallery:results[1]});
  console.log(key,results.map(r=>[r.suspectedOpen.length,r.suspectedBlocked.length]));
  fs.writeFileSync(dir+'/probe.json',JSON.stringify({rows,errors},null,2));
 }
}finally{await browser.close()}
if(errors.length)process.exitCode=1;
