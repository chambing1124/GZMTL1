import * as THREE from 'three';
import type { CollisionWorld } from '../core/Collision';
import { textBoard } from './markers';

const collections: Record<string, [string,string,string,number]> = {
  CJC: ['岭南工艺', '广彩 · 花口瓶', '砖雕 · 花窗', 0x376d62],
  XMK: ['古刹营造', '密檐塔 · 形制', '木构 · 格扇', 0x8f3929],
  DSK: ['东山洋楼', '楼梯 · 瓶式栏杆', '彩窗 · 几何纹', 0x894633],
  LSLY: ['纪念建筑', '纪念碑 · 缩影', '纪念堂 · 柱廊', 0x515b53],
  TYXL: ['广府匠艺', '广彩 · 梅瓶', '满洲窗 · 套色', 0x267e83],
  XL: ['工业记忆', '高炉 · 轮廓', '桁架 · 铆接', 0x995334],
};

/** Small architectural studies on plinths. Keep the central arrival and guide interaction clear. */
export function addStudies(scene: THREE.Scene, station: string, at: THREE.Vector3, collision: CollisionWorld) {
  const theme = collections[station];
  if (!theme) return;
  const bronze = new THREE.MeshStandardMaterial({ color:0xd2a469, metalness:.46, roughness:.39 });
  const body = new THREE.MeshStandardMaterial({ color:theme[3], roughness:.56 });
  const oak = new THREE.MeshStandardMaterial({ color:0x46362f, roughness:.66 });
  const paper = new THREE.MeshStandardMaterial({color:0xc1ae86, emissive:0x1a1109});
  const lamp = new THREE.MeshBasicMaterial({color:0xffe4ac});
  const occlusion = document.createElement('canvas');
  occlusion.width=occlusion.height=96;
  const ctx=occlusion.getContext('2d')!;
  ctx.filter='blur(6px)';
  ctx.fillStyle='rgba(28,18,12,.65)';
  ctx.fillRect(14,19,68,58);
  const shadow = new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(occlusion),transparent:true,depthWrite:false});
  const glazing = new THREE.MeshBasicMaterial({color:0xa3d7d4,transparent:true,opacity:.085,depthWrite:false});
  const cube = new THREE.BoxGeometry();
  for (const side of [-1,1]) {
    const root = new THREE.Group();
    let found = false;
    // Keep the first pair clear of the villa staircase, temple partitions and mall storefront.
    const compact = station === 'DSK' || station === 'XMK' || station === 'TYXL';
    const candidates = compact ? [[1.58,-1.25],[1.68,-.65],[1.45,-1.86],[2.2,-1.1]] : [];
    candidates.push([2.15,-2.45],[2.8,-1.45],[1.55,-3.4],[3.4,-.5],[3.5,-3.4]);
    for (const [dx,dz] of candidates) {
      root.position.set(at.x+side*dx,at.y,at.z+dz);
      if ([-.62,0,.62].some(offset=>collision.resolve(root.position.clone().add(new THREE.Vector3(offset,0,0)),.55))) continue;
      found = true;
      break;
    }
    if (!found) continue;
    const {x,y,z} = root.position;
    collision.addBox(x,z,1.52,.74,0,y-.08,y+2.25);
    scene.add(root);
    const box = (mat:THREE.Material,w:number,h:number,d:number,x:number,y:number,z:number) => {
      const m = new THREE.Mesh(cube,mat);
      m.position.set(x,y,z); m.scale.set(w,h,d); m.receiveShadow=true;
      root.add(m); return m;
    };
    const foot = new THREE.Mesh(new THREE.PlaneGeometry(2.18,1.22),shadow);
    foot.rotation.x=-Math.PI/2;
    foot.position.y=.012;
    root.add(foot);
    box(glazing,1.42,1.47,.006,0,1.5,.317);
    box(bronze,1.48,.025,.71,0,.09,0);
    box(oak,1.46,.7,.69,0,.35,0);
    box(bronze,1.52,.045,.74,0,.71,0);
    box(paper,1.48,.04,.72,0,.75,0);
    box(body,1.5,1.51,.06,0,1.5,-.32);
    for(const u of [-.73,.73]) box(bronze,.035,1.52,.04,u,1.51,.32);
    box(oak,1.54,.1,.76,0,2.29,0);
    box(lamp,1.36,.025,.065,0,2.23,.26);
    const label = new THREE.Mesh(new THREE.PlaneGeometry(1.39,.32),new THREE.MeshBasicMaterial({
      map:textBoard([{text:theme[0]+'    /    0'+(side<0?1:2),size:29,color:'#cfaf7c'},
        {text:theme[side<0?1:2],size:50,color:'#fff0ce',weight:600}],640,150,'#282421')
    }));
    label.position.set(0,.49,.35); root.add(label);
    if (side<0) {
      const profile = station==='XL' ? [[.23,0],[.3,.29],[.19,.83],[.13,.9],[.13,1.14]]
        : station==='LSLY' ? [[.29,0],[.29,.13],[.16,.15],[.11,1.22],[0,1.28]]
        : station==='XMK' ? [[.3,0],[.3,.11],[.22,.14],[.1,1.12],[0,1.34]]
        : [[.17,0],[.19,.06],[.12,.23],[.27,.63],[.28,.77],[.1,.91],[.1,1.08],[.17,1.13]];
      const model = new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r,h])=>new THREE.Vector2(r,h)),24),paper);
      model.position.y=.78;root.add(model);
      profile.slice(0,-1).forEach(([r,h])=>{
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r,.016,5,24),bronze);
        ring.rotation.x=Math.PI/2;ring.position.y=.79+h;root.add(ring);
      });
      if(station==='XMK') for(let i=0;i<6;i++) box(bronze,.57-i*.052,.045,.57-i*.052,0,1+i*.16,0);
    } else {
      for(const s of [-1,1]) {
        box(bronze,1.16,.06,.12,0,1.46+.56*s,0);
        box(bronze,.06,1.14,.12,.55*s,1.46,0);
        for(const t of [-1,1]) box(paper,.039,.72,.065,s*.255,1.46+t*.255,0).rotation.z=s*t*Math.PI/4;
      }
      for(let i=-2;i<=2;i++) box(bronze,.026,1.07,.04,i*.19,1.46,-.075);
      if(station==='LSLY') for(let i=-2;i<=2;i++) box(paper,.095,1.05,.08,i*.19,1.46,.11);
    }
  }
}
