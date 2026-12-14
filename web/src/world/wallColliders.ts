import * as THREE from 'three';
import type { CollisionWorld, Seg } from '../core/Collision';

export type WallSeg = Required<Omit<Seg,'enabled'>>;
type Options = { elevatedTrim?:{minY:number;maxY:number}; minHeight?:number; minLength?:number; maxY?:number; area?:{x:number;z:number;radius:number} };

/** Project only steep wall faces. Preserve the original line and vertical interval.
 * Merging axis-aligned bounds across unrelated meshes can seal doors and stairs. */
export function wallSegmentsFromTriangles(root:THREE.Object3D, opts:Options={}):WallSeg[] {
  const out:WallSeg[]=[];
  const seen=new Set<string>();
  const a=new THREE.Vector3(), b=a.clone(), c=a.clone(), u=a.clone(), v=a.clone();
  const {minHeight=.65,minLength=.16,maxY=Infinity,area}=opts;
  root.updateWorldMatrix(true,true);
  root.traverseVisible(o=>{
    const mesh=o as THREE.Mesh;
    if (!mesh.isMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh ||
        (mesh as THREE.InstancedMesh).isInstancedMesh || mesh.userData.movingLeaf || /hinge|escalator|stair|step|leaf|foliage/i.test(o.name)) return;
    const g=mesh.geometry, pos=g.getAttribute('position'), index=g.index;
    if(!pos)return;
    if (!g.boundingBox) g.computeBoundingBox();
    const bounds=g.boundingBox!.clone().applyMatrix4(o.matrixWorld);
    if(bounds.min.y>maxY || bounds.max.y<.12)return;
    if(area && (bounds.max.x<area.x-area.radius || bounds.min.x>area.x+area.radius ||
      bounds.max.z<area.z-area.radius || bounds.min.z>area.z+area.radius))return;
    // Table tops and bench seats can be thin with open space below them.
    // Use the oriented seat rather than a row of individual invisible legs.
    if (/(bench|tabletop|casebase|casetop|desk)/i.test(o.name) && !/leg|trim/i.test(o.name)) {
      const {min,max}=g.boundingBox!;
      if (max.x-min.x>.22 && max.z-min.z>.18) {
        const ring=[[min.x,min.z],[min.x,max.z],[max.x,max.z],[max.x,min.z]].map(([x,z])=>
          new THREE.Vector3(x,min.y,z).applyMatrix4(o.matrixWorld));
        ring.forEach((p,i)=>{
          const q=ring[(i+1)%4];
          out.push({ax:p.x,az:p.z,bx:q.x,bz:q.z,y0:bounds.min.y,y1:bounds.max.y});
        });
        return;
      }
    }
    const trim=opts.elevatedTrim;
    if (bounds.max.y-bounds.min.y<(trim ? .12 : minHeight))return;
    const read=(p:THREE.Vector3,i:number)=>p.fromBufferAttribute(pos,index?index.getX(i):i).applyMatrix4(o.matrixWorld);
    for(let i=0;i<(index?.count??pos.count);i+=3){
      read(a,i);read(b,i+1);read(c,i+2);
      const y0=Math.min(a.y,b.y,c.y), y1=Math.max(a.y,b.y,c.y);
      // A thin raised cabinet edge or low lintel can hit the player despite being
      // shorter than the step filter. Retain only its measured vertical interval.
      const raised=trim && y0>=trim.minY && y0<=trim.maxY;
      if(y1-y0<(raised ? .12 : minHeight) || y1<.12 || y0>maxY)continue;
      if(area && (Math.max(a.x,b.x,c.x)<area.x-area.radius || Math.min(a.x,b.x,c.x)>area.x+area.radius ||
        Math.max(a.z,b.z,c.z)<area.z-area.radius || Math.min(a.z,b.z,c.z)>area.z+area.radius))continue;
      u.subVectors(b,a).cross(v.subVectors(c,a));
      if(u.lengthSq()<.0001 || u.y*u.y>.015*u.lengthSq())continue;
      // On a vertical triangle the longest horizontal edge spans its full footprint.
      const ab=(a.x-b.x)**2+(a.z-b.z)**2, ac=(a.x-c.x)**2+(a.z-c.z)**2, bc=(b.x-c.x)**2+(b.z-c.z)**2;
      const length=Math.max(ab,ac,bc);
      if(length<minLength**2)continue;
      let p=length===bc?b:a, q=length===ab?b:c;
      if(p.x>q.x || (p.x===q.x && p.z>q.z)) [p,q]=[q,p];
      const key=[p.x,p.z,q.x,q.z,y0,y1].map(n=>Math.round(n*100)).join(',');
      if(seen.has(key))continue;
      seen.add(key);
      out.push({ax:p.x,az:p.z,bx:q.x,bz:q.z,y0,y1});
    }
  });
  return out;
}

export function registerWalls(world:CollisionWorld,root:THREE.Object3D,opts:Options={}) {
  const faces=wallSegmentsFromTriangles(root,opts);
  for(const s of faces)world.addSegment(s.ax,s.az,s.bx,s.bz,s.y0,s.y1);
  return faces.length;
}
