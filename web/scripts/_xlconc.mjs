import { chromium } from 'playwright-core';
const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const b=await chromium.launch({executablePath:EDGE,headless:true,args:['--enable-gpu','--use-angle=d3d11']});const p=await b.newPage({viewport:{width:900,height:600}});
await p.goto('http://localhost:5173/?lang=zh&scene=stationworld&station=XL',{waitUntil:'load',timeout:60000});await p.waitForFunction(()=>window.__gzl1Ready===true,null,{timeout:120000});
const d=await p.evaluate(()=>{const w=window.gzl1.current;const g=w.concourseGroup;const out=[];if(g){g.updateWorldMatrix(true,true);g.traverse(o=>{if(!o.isMesh)return;const e=o.matrixWorld.elements;const x=e[12],y=e[13],z=e[14];const gp=o.geometry?.parameters;if(x>70&&x<110&&z>60&&z<95)out.push({name:o.name,type:o.geometry?.type,pos:[+x.toFixed(1),+y.toFixed(1),+z.toFixed(1)],params:gp?{w:gp.width,h:gp.height,d:gp.depth}:null,mat:o.material?.name,color:o.material?.color?.getHex?.()});});}return out.slice(0,50);});
console.log(JSON.stringify(d));await b.close();
