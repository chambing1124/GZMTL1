import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Tile, TileRoad, XY } from './tileTypes';
import type { UrbanPlan } from './urbanTypes';
import { InstanceBatch, ribbon } from './urbanGeometry';

/** Travel lanes use the measured OSM carriageway width, including separate one-way carriageways. */
function laneCount(road: TileRoad) {
  return Math.max(road.oneway ? 1 : 2, Math.round(road.w / 3.25));
}
function eachSegment(pts: XY[], cb:(p:XY, yaw:number, length:number, distance:number)=>void) {
  let distance=0;
  for(let i=1;i<pts.length;i++) {
    const a=pts[i-1], b=pts[i], dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
    if(len>.02) cb(a,Math.atan2(dy,dx),len,distance);
    distance+=len;
  }
}
export function streetDetails(tile: Tile, plan: UrbanPlan, asphalt: THREE.Material) {
  const group = new THREE.Group(); group.name='Street sections';
  const paint=new InstanceBatch(), kerb=new InstanceBatch(), furniture=new InstanceBatch();
  const mark=(x:number,n:number,yaw:number,len:number,width:number,color=0xdedbd0) => paint.put(x,.065,n,len,1,width,yaw,color);
  for(const s of plan.markings) {
    const road=tile.roads[s.road], lanes=laneCount(road), gap=road.w/lanes;
    eachSegment(s.pts,(p,yaw,len,start)=>{
      const tx=Math.cos(yaw),ty=Math.sin(yaw);
      for(let i=1;i<lanes;i++) {
        const off=i*gap-road.w/2, divider=!road.oneway && i===Math.floor(lanes/2);
        const stripe=(a:number,b:number,color:number) => {
          const mid=(a+b)/2;
          mark(p[0]+mid*tx-ty*off,p[1]+mid*ty+tx*off,yaw,b-a,divider?.21:.15,color);
        };
        if(divider) stripe(0,len,0xd7a851);
        else for(let d=-(start%8);d<len;d+=8) if(d+3>0) stripe(Math.max(0,d),Math.min(d+3,len),0xdfdfd5);
      }
    });
  }
  for(const [x,n,yaw,width,side,index] of plan.crossings) {
    const tx=Math.cos(yaw),ty=Math.sin(yaw), road=tile.roads[index];
    for(let d=-width/2+.55;d<width/2-.3;d+=.86) mark(x-ty*d,n+tx*d,yaw,3.1,.43);
    // Right-hand traffic. Only the inbound lanes get stop bars and a turn arrow.
    const entering=road.oneway === '-1' ? side===1 : side===-1;
    if(road.oneway && !entering) continue;
    const span=road.oneway ? width : width/2, lateral=road.oneway ? 0 : side*width/4;
    mark(x+tx*side*2.85-ty*lateral,n+ty*side*2.85+tx*lateral,yaw,.33,span-.6);
    if(width<9) continue;
    const offset=road.oneway ? -side*(width/2-1.6) : side*1.6;
    const ax=x+tx*side*8.1-ty*offset, ay=n+ty*side*8.1+tx*offset;
    mark(ax,ay,yaw,2.5,.22);
    mark(ax-tx*side*1.03-ty*side*.35,ay-ty*side*1.03+tx*side*.35,yaw-Math.PI/4,.98,.24);
    mark(ax-tx*side*1.03+ty*side*.35,ay-ty*side*1.03-tx*side*.35,yaw+Math.PI/4,.98,.24);
  }
  for(const pts of plan.curbs) eachSegment(pts,(a,yaw,len)=>{
    kerb.put(a[0]+Math.cos(yaw)*len/2,.092,a[1]+Math.sin(yaw)*len/2,len+.01,.16,.22,yaw,0xb2ada2);
  });
  for(const pts of plan.shore) eachSegment(pts,(a,yaw,len,start)=>{
    const tx=Math.cos(yaw),ty=Math.sin(yaw);
    kerb.put(a[0]+tx*len/2,.17,a[1]+ty*len/2,len,.34,.45,yaw,0x9c9b8e);
    furniture.put(a[0]+tx*len/2,1.04,a[1]+ty*len/2,len,.07,.07,yaw,0x576b65);
    for(let d=(4-start%4)%4;d<len;d+=4) furniture.put(a[0]+tx*d,.51,a[1]+ty*d,.11,1.02,.11,yaw,0x63756e);
  });
  const box=new THREE.BoxGeometry(), plane=new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);
  const concrete=new THREE.MeshStandardMaterial({roughness:.91});
  group.add(kerb.mesh(box,concrete,'Stone edging'),furniture.mesh(box,concrete,'Quay railings'));
  const signs=new THREE.MeshStandardMaterial({roughness:.89,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-3});
  group.add(paint.mesh(plane,signs,'Lane markings and crossings',false));
  const decks:THREE.BufferGeometry[]=[], piers=new InstanceBatch(), barriers:THREE.BufferGeometry[]=[];
  for(const i of plan.bridges) {
    const road=tile.roads[i], chain=new THREE.CurvePath<THREE.Vector2>();
    for(let j=1;j<road.pts.length;j++) chain.add(new THREE.LineCurve(new THREE.Vector2(...road.pts[j-1]),new THREE.Vector2(...road.pts[j])));
    const length=chain.getLength(); if(length<.1) continue;
    const count=Math.max(2,Math.ceil(length/4));
    const pts:XY[]=[], heights:number[]=[];
    for(let j=0;j<=count;j++) {
      const d=j/count*length,p=chain.getPoint(j/count);
      const h=.055+Math.min(Math.max(1,road.layer)*5.3,road.ramp0?d*.12:Infinity,road.ramp1?(length-d)*.12:Infinity);
      pts.push([p.x,p.y]); heights.push(h);
      if(j%9===4 && h>1.5) piers.put(p.x,h/2,p.y,1.25,h,1.4);
    }
    const deck=ribbon(pts,road.w,0,8); if(!deck) continue;
    const pos=deck.attributes.position;
    for(let j=0;j<pos.count;j++) pos.setY(j,heights[j>>1]);
    deck.computeVertexNormals(); decks.push(deck);
    for(const side of [0,1]) {
      const p:number[]=[],idx:number[]=[];
      for(let j=0;j<heights.length;j++) {
        const x=pos.getX(j*2+side),z=pos.getZ(j*2+side),h=heights[j];
        p.push(x,h-.55,z,x,h+.44,z);
        if(j) idx.push(j*2-2,j*2-1,j*2,j*2,j*2-1,j*2+1);
      }
      const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(p,3)); g.setIndex(idx); g.computeVertexNormals(); barriers.push(g);
    }
  }
  if(decks.length) {
    const mesh=new THREE.Mesh(mergeGeometries(decks)!,asphalt); mesh.name='Elevated road decks'; mesh.castShadow=mesh.receiveShadow=true;
    const guard=new THREE.Mesh(mergeGeometries(barriers)!,new THREE.MeshStandardMaterial({color:0x9a978d,side:THREE.DoubleSide})); guard.castShadow=true;
    group.add(mesh,guard,piers.mesh(box,concrete,'Bridge piers'));
  }
  return group;
}
