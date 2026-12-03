import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage({viewport:{width:1280,height:720}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:5173/?lang=zh&scene=world&station=CJC',{waitUntil:'load',timeout:60000});
await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000}); await p.waitForTimeout(700);
const height=await p.evaluate(()=>{const ph=window.gzl1.player.heightAt;const zs=[];for(let z=-23;z<=18;z+=0.5)zs.push(+z.toFixed(1));const ys=zs.map(z=>+ph(0,z).toFixed(3));let max=0;for(let i=1;i<ys.length;i++)max=Math.max(max,Math.abs(ys[i]-ys[i-1]));return {min:Math.min(...ys),max:Math.max(...ys),maxStep:+max.toFixed(3)};});
await p.evaluate(()=>{window.gzl1.engine.start();window.gzl1.player.enabled=true;const el=document.querySelector('.paused');if(el)el.style.display='none';window.gzl1.input.keys.add('KeyW');});
const track=[];let maxStep=0;
for(let i=0;i<36;i++){await p.waitForTimeout(700);const pos=await p.evaluate(()=>window.gzl1.player.position.toArray().map(v=>+v.toFixed(2)));if(track.length){const q=track[track.length-1];maxStep=Math.max(maxStep,Math.hypot(pos[0]-q[0],pos[1]-q[1],pos[2]-q[2]));}track.push(pos);}
const end=await p.evaluate(()=>({id:window.gzl1.current.id,children:window.gzl1.current.scene.children.length}));
await p.screenshot({path:'C:/Users/18312/GZL1_Project/.dream-loop/continuity_walk.png'});
const loc=await p.evaluate(()=>window.gzl1.ui.location);
const ok=end.id==='world' && height.maxStep<0.5 && track[track.length-1][2]>16 && track[track.length-1][1]>=0;
console.log(JSON.stringify({ok,id:end.id,sceneChildren:end.children,height,maxStep:+maxStep.toFixed(2),start:track[0],end:track[track.length-1],zone:loc,track:track.filter((_,i)=>i%6===0),errs:errs.slice(0,3)}));
if(!ok) process.exit(1);
await b.close();
