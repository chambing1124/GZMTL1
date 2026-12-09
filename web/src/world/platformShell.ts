import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Build independent rectangular tile courses and enamel panels with native planes. The kit
 * supplies the surveyed bounds, UV orientation and instance transforms, including mirrored bays. */
export function buildPlatformShell(root:THREE.Object3D) {
  // 地面标线/盲道与地板是共面的（kit 里 y 完全相同），会 z-fighting 闪。
  // 用 polygonOffset 把它们压到地板前面 1 个单位。
  root.traverse(o => {
    if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return;
    const n = o.name || '', mn = o.material.name || '';
    if (!/DoorMarkings|Tactile|Scuff|Decal/i.test(n) && !/^M_Floor_(Tactile|DoorMarking)/.test(mn)) return;
    const m = o.material as THREE.MeshStandardMaterial;
    m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; m.needsUpdate = true;
  });
  // Blender exports the collision proxies as opaque meshes. Remove their entire
  // subtrees before baking, otherwise the PSD lines and escalators become solid walls.
  const proxies: THREE.Object3D[] = [];
  root.traverse(o => { if (o.name.startsWith('COL_')) proxies.push(o); });
  for (const proxy of proxies) proxy.removeFromParent();
  root.traverse(o=>{
    if(!(o instanceof THREE.Mesh) || Array.isArray(o.material) || !/^M_(Floor_(Granite600|TactileWarn|TactileGuide)|Wall_EnamelPanel)$/.test(o.material.name)) return;
    const source=o.geometry as THREE.BufferGeometry;
    const pos=source.attributes.position,uv=source.attributes.uv,idx=source.index;
    if(!uv || !idx || idx.count%6) return;
    const pieces:THREE.BufferGeometry[]=[];
    for(let i=0;i<idx.count;i+=6) {
      const ids=Array.from(new Set(Array.from({length:6},(_,k)=>idx.getX(i+k))));
      if(ids.length!==4) return; // Non-rectangular concourse slabs retain their stair openings.
      const a=new THREE.Vector3().fromBufferAttribute(pos,idx.getX(i));
      const v=new THREE.Vector3().fromBufferAttribute(pos,idx.getX(i+1)).sub(a);
      const w=new THREE.Vector3().fromBufferAttribute(pos,idx.getX(i+2)).sub(a);
      const normal=v.clone().cross(w).normalize();
      const corners=ids.map(id=>new THREE.Vector3().fromBufferAttribute(pos,id));
      const bounds=new THREE.Box3().setFromPoints(corners), size=bounds.getSize(new THREE.Vector3());
      const u=size.x>1e-4?new THREE.Vector3(1,0,0):new THREE.Vector3(0,1,0), up=normal.clone().cross(u);
      const extent=(axis:THREE.Vector3)=>Math.abs(size.dot(axis));
      if(extent(normal)>.002 || extent(u)<.005 || extent(up)<.005) return;
      const plane=new THREE.PlaneGeometry(extent(u),extent(up));
      plane.applyMatrix4(new THREE.Matrix4().makeBasis(u,up,normal).setPosition(bounds.getCenter(new THREE.Vector3())));
      for(let k=0;k<4;k++) {
        const point=new THREE.Vector3().fromBufferAttribute(plane.attributes.position,k);
        const at=corners.findIndex(c=>c.distanceToSquared(point)<1e-6); if(at<0) return;
        plane.attributes.uv.setXY(k,uv.getX(ids[at]),uv.getY(ids[at]));
      }
      pieces.push(plane);
    }
    if(pieces.length){o.geometry=mergeGeometries(pieces)!;o.geometry.name='Native station shell';}
  });
}
