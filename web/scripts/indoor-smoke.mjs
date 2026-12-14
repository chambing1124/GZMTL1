// With the API and Vite running, use node web/scripts/indoor-smoke.mjs. Override BASE_URL or BROWSER_PATH as needed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {chromium} from 'playwright-core';
const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH || undefined, channel:process.env.BROWSER_PATH ? undefined : 'msedge',args:['--enable-gpu','--use-angle=d3d11']});
const results=[];
const errors=[];
try{
 const p=await browser.newPage({viewport:{width:1344,height:756}});
 p.on('pageerror',e=>errors.push(e.message));
 for(const station of ['XL','CJC','XMK','LSLY','DSK','TYXL']){
  await p.goto((process.env.BASE_URL || 'http://127.0.0.1:5173/')+'?scene=stationworld&start=platform&station='+station);
  await p.waitForFunction(()=>window.__gzl1Ready&&window.gzl1.current?.id==='stationworld',null,{timeout:90000});
  const levels=await p.evaluate(()=>{
   const {current:c,player:p}=window.gzl1;
   const oldScene=c.scene.uuid;
   const ride=(id)=>{
    const interaction=c.ctx.interactor.all().find(i=>i.id===id);
    p.teleport(interaction.position.x,interaction.position.z);
    p.position.y=interaction.position.y;
    p.syncView();
    if(interaction.enabled && !interaction.enabled()) throw Error('Unavailable at expected landing: '+id);
    interaction.onActivate();
    const samples=[];
    for(let i=0;i<33;i++){c.update(0.1,i*0.1); samples.push(p.position.y);}
    return samples;
   };
   const up=ride('escalator-up');
   const concourse=c.concourse;
   const gates=c.ctx.interactor.all().filter(i=>/^gate-\d+$/.test(i.id));
   if(gates.length!==9) throw Error('Expected nine gates');
   for(const g of gates) {
     const index=Number(g.id.slice(5)), barrier=concourse.embeddedGates[index].barrier;
     const flaps=concourse.flaps.filter(f=>f.pass===index);
     concourse.updateEmbeddedGates(.2);
     if(!g.enabled()||!barrier.enabled||flaps.length!==2||flaps.some(f=>!c.scene.getObjectById(f.obj.id))) throw Error('Gate not closed '+g.id);
     g.onActivate(); concourse.updateEmbeddedGates(.2);
     if(barrier.enabled||flaps.some(f=>f.obj.scale.z>.2)) throw Error('Gate failed '+g.id);
     concourse.passages[index].until=0; concourse.updateEmbeddedGates(.2);
     if(!barrier.enabled||flaps.some(f=>f.obj.scale.z<.98)) throw Error('Gate did not reset '+g.id);
   }
   // Check both sides of the underground culling boundary after the hall ride.
   const surface=c.cullSplit?.above;
   if(!surface?.length || !c.exitAt) throw Error('Missing street meshes or exit');
   const checkSurface=(x,z,visible)=>{
     p.teleport(x,z); p.position.y=c.hallY; p.syncView(); c.update(1/60,4);
     if(surface.some(mesh=>mesh.visible!==visible)) throw Error('Unexpected street visibility at '+x);
   };
   checkSurface(c.origin.x+21,c.origin.z+2.5,false);
   checkSurface(c.exitAt.x-5,c.exitAt.z,true);
   const down=ride('escalator-down');
   return {station:c.station,gates:gates.length,surfaceMeshes:surface.length,up:up.at(-1),down:down.at(-1),continuous:up.every((y,i)=>i===0||Math.abs(y-up[i-1])<0.35)&&down.every((y,i)=>i===0||Math.abs(y-down[i-1])<0.35),sameScene:oldScene===c.scene.uuid,hallY:c.hallY,deckY:c.deckY,panes:c.screenDoors.length};
  });
  results.push(levels); console.log(levels);
  assert.equal(levels.station,station);
  assert.ok(Math.abs(levels.up-levels.hallY)<0.05&&Math.abs(levels.down-levels.deckY)<0.05&&levels.sameScene&&levels.continuous);
  assert.equal(levels.panes,120);
 }
 assert.deepEqual(errors,[]);
}finally{
 await browser.close();
 if (process.env.SMOKE_OUTPUT) fs.writeFileSync(process.env.SMOKE_OUTPUT,JSON.stringify({results,errors},null,2));
}
