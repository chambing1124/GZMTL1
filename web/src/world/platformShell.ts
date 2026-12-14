import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Build independent rectangular tile courses and enamel panels with native planes. The kit
 * supplies the surveyed bounds, UV orientation and instance transforms, including mirrored bays. */
export function buildPlatformShell(root:THREE.Object3D) {
  platformFittings(root);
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

function platformFittings(root:THREE.Object3D) {
  const frame = new THREE.MeshStandardMaterial({color:0x343433,metalness:.43,roughness:.45});
  const steel = new THREE.MeshStandardMaterial({name:'M_Steel_Armrest',color:0xbdb9ac,metalness:.72,roughness:.33});
  const lamp = new THREE.MeshStandardMaterial({color:0xfff7e9,emissive:0xfff4dc,emissiveIntensity:1.6});
  const caution = new THREE.MeshStandardMaterial({color:0xcb341d,emissive:0x8b1b09,roughness:.5});
  const poster=document.createElement('canvas');
  poster.width=384;
  poster.height=512;
  const ctx=poster.getContext('2d')!;
  ctx.fillStyle='#fefaf0';
  ctx.fillRect(0,0,384,512);
  ctx.fillStyle='#17475c';
  ctx.fillRect(0,0,384,92);
  ctx.fillStyle='#fff';
  ctx.textAlign='center';
  ctx.font='bold 40px sans-serif';
  ctx.fillText('乘车安全提示',192,62);
  ctx.strokeStyle='#b82d23';
  ctx.lineWidth=12;
  ctx.beginPath();
  ctx.arc(192,202,76,0,Math.PI*2);
  ctx.stroke();
  ctx.fillStyle='#252f36';
  for(const x of [148,201]) ctx.fillRect(x,159,35,85);
  ctx.beginPath();
  ctx.moveTo(138,148);
  ctx.lineTo(246,256);
  ctx.stroke();
  ctx.font='bold 31px sans-serif';
  ctx.fillText('请勿倚靠屏蔽门',192,339);
  ctx.font='20px sans-serif';
  ctx.fillText('Do not lean on the doors',192,377);
  ctx.fillStyle='#b82d23';
  ctx.fillRect(31,420,322,4);
  ctx.font='bold 23px sans-serif';
  ctx.fillText('先下后上   有序候车',192,475);
  const map=new THREE.CanvasTexture(poster);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  const notice=new THREE.MeshBasicMaterial({map});
  const stripe=document.createElement('canvas');
  stripe.width=1024;
  stripe.height=64;
  const band=stripe.getContext('2d')!;
  band.fillStyle='#aa2619';
  band.fillRect(0,0,1024,64);
  band.fillStyle='#fff1cd';
  band.font='bold 33px sans-serif';
  band.textAlign='center';
  band.fillText('◀    请勿倚靠     DO NOT LEAN    ▶',512,44);
  const stripeMap=new THREE.CanvasTexture(stripe);
  stripeMap.colorSpace=THREE.SRGBColorSpace;
  stripeMap.anisotropy=4;
  const stripePrint=new THREE.MeshBasicMaterial({map:stripeMap});
  const batches=new Map<THREE.Material,THREE.BufferGeometry[]>();
  function insert(m:THREE.Material,g:THREE.BufferGeometry,x:number,y:number,z:number){
    const list=batches.get(m)??[];
    list.push(g.translate(x,y,z));
    batches.set(m,list);
  }
  const box=(m:THREE.Material,x:number,y:number,z:number,w:number,h:number,d:number)=>
    insert(m,new THREE.BoxGeometry(w,h,d),x,y,z);
  // Only bridge the fixed piers. The moving leaves already carry yellow safety decals.
  const centres:number[]=[];
  root.traverse(o=>{
    if(/^PSD_N_Door_\d+-\d+_L$/.test(o.name)) centres.push(o.position.x+.5);
  });
  centres.sort((a,b)=>a-b);
  for(const side of [-1,1]){
    box(frame,0,2.151,side*5.711,140,.056,.053);
    box(lamp,0,2.185,side*5.703,140,.033,.024);
    box(steel,0,2.223,side*5.716,140,.024,.063);
    box(frame,0,2.795,side*5.726,140,.061,.077);
    box(lamp,0,2.757,side*5.706,140,.023,.046);
    for(let i=1;i<centres.length;i++){
      const x=(centres[i]+centres[i-1])/2,w=centres[i]-centres[i-1]-2.2;
      if(w<=0) continue;
      box(caution,x,1.091,side*5.813,w,.088,.009);
      box(frame,x,1.033,side*5.813,w,.012,.012);
      for(const dir of [-1,1]){
        insert(stripePrint,new THREE.PlaneGeometry(Math.min(1.19,w*.46),.087).rotateY(side>0?Math.PI:0),
          x+dir*w*.25,1.091,side*5.798);
        box(frame,x+dir*w*.5,2.494,side*5.711,.015,.49,.036);
      }
      box(steel,x,2.107,side*5.738,w,.019,.029);
      box(frame,x,.164,side*5.793,w,.096,.019);
      box(frame,x,1.06,side*5.784,.044,2.04,.04);
      if(i%5===3 || i%5===2) continue;
      const cx=x+.55*side;
      box(frame,cx,1.57,side*5.808,.725,.923,.08);
      for(const dir of [-1,1]) box(steel,cx+dir*.34,1.57,side*5.766,.021,.885,.027);
      box(lamp,cx,1.57,side*5.772,.644,.853,.017);
      insert(notice,new THREE.PlaneGeometry(.64,.85).rotateY(side>0?Math.PI:0),cx,1.57,side*5.757);
    }
    for(const centre of [-58.5,-40.5,-22.5,22.5,40.5,58.5]){
      box(frame,centre,.376,side*.259,1.873,.063,.067);
      for(const dx of [-.694,.694]){
        box(steel,centre+dx,.046,side*.254,.073,.336,.079);
        box(steel,centre+dx,.016,side*.254,.204,.036,.355);
      }
      for(const x of [centre-.956,centre,centre+.956]){
        const curve=new THREE.CatmullRomCurve3([
          new THREE.Vector3(0,.407,.358),new THREE.Vector3(0,.595,.37),
          new THREE.Vector3(0,.646,.334),new THREE.Vector3(0,.657,.103)
        ]);
        insert(steel,new THREE.TubeGeometry(curve,9,.018,8).rotateY(side>0?0:Math.PI),x,0,0);
      }
      for(const dx of [-.7125,-.2375,.2375,.7125]){
        // Roll the curved back into the pan using a shared indexed grid.
        const pan=new THREE.PlaneGeometry(.426,1,6,8);
        const section=[[.538,.43],[.516,.46],[.382,.451],[.21,.444],[.141,.458],[.102,.503],[.086,.647],[.063,.811],[.055,.852]];
        section.forEach(([z,y],j)=>{
          for(let k=0;k<=6;k++){
            const camber=.014*(1-((k-3)/3)**2);
            pan.attributes.position.setXYZ(j*7+k,side*(3-k)*.071,y-(j<5?camber:0),side*(z-(j>=5?camber:0)));
          }
        });
        pan.computeVertexNormals();
        insert(steel,pan,centre+dx,0,0);
        for(const edge of [-1,1]){
          const rib=new THREE.CatmullRomCurve3([
            new THREE.Vector3(0,.451,.524),new THREE.Vector3(0,.432,.252),
            new THREE.Vector3(0,.446,.134),new THREE.Vector3(0,.486,.099),
            new THREE.Vector3(0,.854,.055)]);
          insert(steel,new THREE.TubeGeometry(rib,10,.011,6).rotateY(side>0?0:Math.PI),centre+dx+edge*.218,0,0);
        }
        box(steel,centre+dx,.855,side*.052,.444,.024,.035);
        box(steel,centre+dx,.444,side*.529,.444,.029,.028);
      }
    }
  }
  for(const [material,parts] of batches){
    const mesh=new THREE.Mesh(mergeGeometries(parts)!,material);
    mesh.name='Platform fixed fittings';
    root.add(mesh);
  }
}
