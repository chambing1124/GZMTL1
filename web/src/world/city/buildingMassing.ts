import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash01 } from '../../core/geo';
import { extrudeWalls, flatPolygon, InstanceBatch } from './urbanGeometry';
import type { CityLot, Outline } from './urbanTypes';
import type { XY } from './tileTypes';

export interface BuildingPalette {
  facade: Record<string,THREE.MeshStandardMaterial>;
  stone: THREE.Material;
  roof: THREE.Material;
  tileRoof: THREE.Material;
  trim: THREE.Material;
  glazing: THREE.Material;
}
const BAY={u:7.2,v:6.4};
const wallTints=[0xe7dbcd,0xd7ddd5,0xf5ecdd,0xe0d8d3,0xe2e6e0];
const glassTints=[0xbfdbdd,0xcad9eb,0xb3cbcc,0xe3e9e7];

/** Trim triangles of the roof outline at the ridge so even a concave villa gets two real slopes. */
function pitched(foot:Outline, h:number, tangent:number) {
  const g=flatPolygon(foot.poly,foot.holes,h,2.5); if(!g || !g.index) return null;
  const nx=-Math.sin(tangent), ny=Math.cos(tangent);
  const project=(p:XY)=>p[0]*nx+p[1]*ny;
  const values=foot.poly.map(project), lo=Math.min(...values), hi=Math.max(...values),mid=(lo+hi)/2;
  const pitch=Math.min(.45,7/Math.max(1,hi-lo));
  const p=g.attributes.position, pos:number[]=[],uv:number[]=[];
  for(let k=0;k<g.index.count;k+=3) {
    const tri:XY[]=[0,1,2].map(j=>{const i=g.index!.getX(k+j);return [p.getX(i),-p.getZ(i)];});
    for(const side of [-1,1]) {
      const face:XY[]=[];
      for(let j=0;j<3;j++) {
        const a=tri[j],b=tri[(j+1)%3],da=project(a)-mid,db=project(b)-mid;
        if(da*side>=0) face.push(a);
        if(da*db<0) {const t=da/(da-db);face.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);}
      }
      for(let j=1;j+1<face.length;j++) for(const q of [face[0],face[j],face[j+1]]) {
        pos.push(q[0],h+(.5*(hi-lo)-Math.abs(project(q)-mid))*pitch,-q[1]);
        uv.push((q[0]*Math.cos(tangent)+q[1]*Math.sin(tangent))/2.5,project(q)/2.5);
      }
    }
  }
  g.dispose(); const out=new THREE.BufferGeometry();out.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));out.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));out.computeVertexNormals();return out;
}

export function buildMassing(lots:CityLot[], palette:BuildingPalette) {
  const group=new THREE.Group(); group.name='Street blocks and buildings';
  const buckets=new Map<THREE.Material,THREE.BufferGeometry[]>();
  const frames=new InstanceBatch(), panes=new InstanceBatch();
  const append=(mat:THREE.Material,g:THREE.BufferGeometry|null)=>{
    if(!g) return;
    if(!buckets.has(mat)) buckets.set(mat,[]);
    buckets.get(mat)!.push(g);
  };
  for(const lot of lots) {
    const h=Math.max(4.2,lot.h), isGlass=lot.style==='glass' || (lot.style==='commercial' && h>=52);
    const finish=palette.facade[isGlass?'glass':lot.style]??palette.facade.concrete;
    const tint=new THREE.Color((isGlass?glassTints:wallTints)[Math.floor(hash01(lot.id)* (isGlass?glassTints.length:wallTints.length))]);
    const skin=(f:Outline,bottom:number,top:number,material:THREE.Material,windowed=false)=>{
      for(const ring of [f.poly,...f.holes]) for(const g of extrudeWalls(ring,bottom,top,BAY,lot.id)??[]) {
        if(windowed) {
          const p=g.attributes.position, color=new Float32Array(p.count*3);
          for(let i=0;i<p.count;i++) {const gain=p.getY(i)>bottom+.1?1:.84; color.set([tint.r*gain,tint.g*gain,tint.b*gain],i*3);}
          g.setAttribute('color',new THREE.BufferAttribute(color,3));
        }
        append(material,g);
      }
    };
    const lid=(f:Outline,y:number)=>append(palette.roof,flatPolygon(f.poly,f.holes,y,6));
    const plinth=Math.min(h*.38,isGlass?6.4:3.6);
    const upperEnd=h-Math.min(h*.16,isGlass?11:4.2);
    const [a,b]=lot.entry, dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)||1, yaw=Math.atan2(dy,dx);
    const tx=dx/len,ty=dy/len, ox=ty,oy=-tx, cx=(a[0]+b[0])/2,cy=(a[1]+b[1])/2;
    const at=(s:number,d:number):XY=>[cx+tx*s+ox*d,cy+ty*s+oy*d];
    const put=(batch:InstanceBatch,s:number,out:number,y:number,w:number,height:number,depth:number,color:number)=>{
      const [x,n]=at(s,out); batch.put(x,y,n,w,height,depth,yaw,color);
    };
    let base:Outline=lot;
    if(len>4 && plinth>2.4) {
      const halfDoor=isGlass?1.55:1, opening=lot.poly.findIndex(p=>p[0]===a[0] && p[1]===a[1]);
      if(opening>=0) {
        const poly=lot.poly.slice(); poly.splice(opening+1,0,at(-halfDoor,0),at(-halfDoor,-.58),at(halfDoor,-.58),at(halfDoor,0));
        base={poly,holes:lot.holes};
        put(panes,0,-.54,1.18,2*halfDoor-.12,2.36,.06,0x586c6b);
        put(frames,0,-.49,1.17,.07,2.34,.09,0xcccac0);
        put(frames,0,-.18,2.54,2*halfDoor+.42,.27,.84,0xab9f8d);
      }
      for(let s=3.4;s<len/2-1.6;s+=4) for(const sign of [-1,1]) {
        put(panes,s*sign,.04,plinth*.51,2.65,plinth*.70,.09,0x889997);
        put(frames,s*sign,.12,.42,2.85,.14,.24,0xc0b5a6);
      }
    }
    if(plinth>2.4) for(let i=0;i<lot.poly.length;i++) {
      const v0=lot.poly[i],v1=lot.poly[(i+1)%lot.poly.length];
      if(v0[0]===a[0] && v0[1]===a[1]) continue;
      const x=v1[0]-v0[0],n=v1[1]-v0[1],length=Math.hypot(x,n),angle=Math.atan2(n,x);
      if(length<7) continue;
      const bays=Math.max(1,Math.floor(length/4.6));
      for(let j=0;j<bays;j++) {
        const t=(j+.5)/bays, px=v0[0]+x*t+n/length*.06, pn=v0[1]+n*t-x/length*.06;
        const paneWidth=Math.min(3.6,length/bays-.65);
        panes.put(px,plinth*.50,pn,paneWidth,plinth*.67,.10,angle,0x779394);
        frames.put(px,plinth*.17,pn,paneWidth+.18,.12,.21,angle,0xb0aa9f);
      }
    }
    skin(base,0,plinth,palette.stone); lid(lot,plinth);
    skin(lot.upper,plinth,upperEnd,finish,true); lid(lot.upper,upperEnd);
    skin(lot.crown,upperEnd,h,finish,true);
    if((lot.style==='lingnan' || lot.style==='brick_red') && h<21) append(palette.tileRoof,pitched(lot.crown,h,yaw));
    else {
      lid(lot.crown,h);
      skin(lot.crown,h,h+.46,palette.trim);
      const [px,pn]=lot.plant; frames.put(px,h+.77,pn,1.7,1.54,1.45,yaw,0x95948a);
    }
    // Actual projecting mullions or balcony slabs on the longest front of the recessed main body.
    const edges=lot.upper.poly.map((p,i)=>[p,lot.upper.poly[(i+1)%lot.upper.poly.length]]);
    const [u,v]=edges.reduce((best,edge)=>Math.hypot(edge[1][0]-edge[0][0],edge[1][1]-edge[0][1])>Math.hypot(best[1][0]-best[0][0],best[1][1]-best[0][1])?edge:best);
    const ux=v[0]-u[0],uy=v[1]-u[1], span=Math.hypot(ux,uy),angle=Math.atan2(uy,ux);
    if(span>6 && upperEnd>plinth+2) {
      const mx=(u[0]+v[0])/2+uy/span*.14, my=(u[1]+v[1])/2-ux/span*.14;
      if(isGlass) for(let s=3;s<span-2;s+=5.6) frames.put(u[0]+ux*s/span, (plinth+upperEnd)/2,u[1]+uy*s/span,.27,upperEnd-plinth,.58,angle,0xa1b3b5);
      else for(let y=plinth+3.2;y<upperEnd-.2;y+=h>55?9.6:3.2) frames.put(mx,y,my,span*.67,.22,.84,angle,0xc4bcae);
    }
  }
  for(const [mat,geometries] of buckets) {
    const geo=mergeGeometries(geometries)!;
    const mesh=new THREE.Mesh(geo,mat); mesh.name=mat.name || 'Building skin'; mesh.castShadow=mesh.receiveShadow=true; group.add(mesh);
  }
  const box=new THREE.BoxGeometry();
  group.add(frames.mesh(box,palette.trim,'Balconies, fins and roof plant'),panes.mesh(box,palette.glazing,'Recessed lobbies and shopfront glass'));
  return group;
}
