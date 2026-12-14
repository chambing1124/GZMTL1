import * as THREE from 'three';

import type { Assets } from '../core/Assets';

type Skin = 'office' | 'housing' | 'brick' | 'retail';
type Tower={mesh:THREE.Mesh<THREE.BoxGeometry>,x:number,z:number,w:number,d:number,h:number};
const blocks=new WeakMap<THREE.Scene,Tower[]>();

// The surface atlas packs relief in red, roughness in green and metallic trim in blue.
export async function prepareDistrict(scene:THREE.Scene,assets:Assets,station:string){
  const mats=new Map<Skin,THREE.MeshStandardMaterial>();
  libraries.set(scene,mats);
  blocks.set(scene,[]);
  const skins:Skin[]=['housing'];
  if(station==='TYXL')skins.push('office','retail');
  if(station==='DSK'||station==='XL')skins.push('brick');
  await Promise.all(skins.map(async skin=>{
    const prefix='/assets/textures/surfaces/'+skin;
    const [map,mask]=await Promise.all([assets.texture(prefix+'-facade.webp'),
      assets.texture(prefix+'-surface.webp',{srgb:false})]);
    const curtain=skin==='office'||skin==='retail';
    mats.set(skin,new THREE.MeshStandardMaterial({map,roughnessMap:mask,roughness:1,
      metalnessMap:mask,metalness:1,vertexColors:true,bumpMap:mask,bumpScale:curtain?.009:.03,
      envMapIntensity:curtain?1.48:.84}));
  }));
}

// Bake sky visibility and diffuse bounce from nearby walls once, before static merging.
export function bakeDistrictLight(scene:THREE.Scene,kiosk:THREE.Group,renderer:THREE.WebGLRenderer,low:boolean){
  const lots=blocks.get(scene)?.filter(o=>o.mesh.visible&&o.mesh.parent===scene)??[];
  for(const lot of lots){
    const near=lots.filter(b=>b!==lot&&Math.abs(b.x-lot.x)<42&&Math.abs(b.z-lot.z)<42);
    const {position,normal,color}=lot.mesh.geometry.attributes;
    for(let i=0;i<position.count;i++){
      const x=lot.x+position.getX(i),z=lot.z+position.getZ(i),height=lot.h/2+position.getY(i);
      let occlusion=0;
      for(const b of near){
        const dx=b.x-x,dz=b.z-z,dy=b.h-height;
        const dot=dx*normal.getX(i)+dz*normal.getZ(i);
        if(dy<=0||dot<=0)continue;
        const range=Math.max(1,Math.hypot(dx,dz));
        const gap=Math.max(1,Math.hypot(Math.max(0,Math.abs(dx)-b.w/2),Math.max(0,Math.abs(dz)-b.d/2)));
        occlusion+=dot/range*Math.atan2(dy,gap)*Math.atan2((b.d+b.w)/4,gap);
      }
      const sky=Math.exp(-.31*occlusion),bounce=.13*Math.exp(-height/4);
      color.setXYZ(i,color.getX(i)*(.25+.75*sky+bounce),color.getY(i)*(.25+.75*sky+.74*bounce),
        color.getZ(i)*(.28+.76*sky+.48*bounce));
    }
  }
  blocks.delete(scene);
  if(low)return;
  // Capture just the neighbouring facades in a small, static reflection probe.
  // No train, NPC, screen-space pass or per-frame cube camera.
  const proxy=new THREE.Scene();
  proxy.background=scene.environment ?? new THREE.Color(0xc1d6e3);
  const origin=kiosk.position.clone();origin.y=1.55;
  const materials=new Map<THREE.Material,THREE.MeshBasicMaterial>();
  for(const {mesh,x,z} of lots){
    if(Math.hypot(x-origin.x,z-origin.z)>85)continue;
    const source=mesh.material as THREE.MeshStandardMaterial;
    let mat=materials.get(source);
    if(!mat){
      mat=new THREE.MeshBasicMaterial({map:source.map,vertexColors:true});
      materials.set(source,mat);
    }
    const wall=new THREE.Mesh(mesh.geometry,mat);
    wall.position.copy(mesh.position).sub(origin);
    proxy.add(wall);
  }
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(190,190),new THREE.MeshBasicMaterial({color:0x676461}));
  ground.rotation.x=-Math.PI/2;ground.position.y=-1.3;proxy.add(ground);
  const pmrem=new THREE.PMREMGenerator(renderer);
  try{
    const probe=pmrem.fromScene(proxy,.01,.2,200,{size:64});
    probe.texture.userData.shared=true;
    kiosk.traverse(o=>{
      const m=(o as THREE.Mesh).material as THREE.MeshStandardMaterial;
      if(m?.isMeshStandardMaterial && (m.transparent || m.metalness>.5)){
        m.envMap=probe.texture;
        m.envMapIntensity=m.transparent?1.32:1.05;
      }
    });
    return probe;
  }finally{
    pmrem.dispose();
    ground.geometry.dispose();ground.material.dispose();
    materials.forEach(m=>m.dispose());
  }
}

// Share the atlases within a district, never across independently disposed scenes.
const roofCache = new WeakMap<THREE.Scene,THREE.MeshStandardMaterial>();
const libraries = new WeakMap<THREE.Scene,Map<Skin,THREE.MeshStandardMaterial>>();
export function districtTower(scene:THREE.Scene, skin:Skin, x:number,z:number,w:number,h:number,d:number,variant:number, rooftop=false) {
  let materials=libraries.get(scene);
  if(!materials) libraries.set(scene,materials=new Map());
  const mat=materials.get(skin) ?? materials.get("housing") ?? new THREE.MeshStandardMaterial({vertexColors:true});
  materials.set(skin,mat);
  const geo=new THREE.BoxGeometry(w,h,d,4,6,4);
  const {position,normal,uv}=geo.attributes;
  const rgb=new THREE.BufferAttribute(new Float32Array(position.count*3),3);
  const floors=Math.max(1,Math.round(h/(skin==='office'?3.85:3.15)));
  const tone=new THREE.Color((skin==='office'?[0xe1e8e6,0xf1eee4,0xcbd3d2]:[0xf1e3d2,0xe1ded7,0xcfc8b9])[variant%3]);
  for(let i=0;i<position.count;i++){
    const height=position.getY(i)/h+.5;
    const side=normal.getX(i)!==0;
    const horizontal = side ? position.getZ(i)/d : position.getX(i)/w;
    const sheen = skin === 'office' ? .94+.19*Math.cos(horizontal*6+variant) : 1;
    const exposure = .91+.09*Math.sin(variant+horizontal*5+height*3);
    const brightness=(.74+.42*Math.sqrt(Math.max(0,height)))*(side ? .83 : 1)*sheen*exposure;
    rgb.setXYZ(i,tone.r*brightness,tone.g*brightness,tone.b*brightness);
    if(normal.getY(i)) uv.setXY(i,.002,.002);
    else uv.setXY(i,uv.getX(i)*Math.round((side?d:w)/3.3)/4+.25*(variant%4),height*floors/4);
  }
  geo.setAttribute('color',rgb);
  const block=new THREE.Mesh(geo,mat);
  block.position.set(x,h/2+.12,z); block.receiveShadow=true;
  scene.add(block);
  blocks.get(scene)?.push({mesh:block,x,z,w,h,d});
  if (rooftop) {
    const roofFinish=roofCache.get(scene) ?? new THREE.MeshStandardMaterial({color:0x968e80,roughness:.88});
    roofCache.set(scene,roofFinish);
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(w+.42,.32,d+.42),roofFinish);
    parapet.position.set(x,h+.23,z);
    const head = new THREE.Mesh(new THREE.BoxGeometry(w*.34,2.15,d*.42),roofFinish);
    head.position.set(x+w*.21,h+1.42,z);
    scene.add(parapet,head);
  }
  return block;
}

// Upper storeys share the district materials. All ground floor bays use a single shop strip.
export function infillShops(scene:THREE.Scene, collision:import('../core/Collision').CollisionWorld,
  station:string, ex:number,ez:number,front:number) {
  const cbd=station==='TYXL';
  const canvas=document.createElement('canvas');
  canvas.width=1024; canvas.height=256;
  const c=canvas.getContext('2d')!;
  const names=station==='DSK'?['东山咖啡','花房','小洋楼书店']:cbd?['天河运动','花城眼镜','南方书局']:
    station==='XL'?['老厂五金','广钢冰室','单车维修']:['广府茶庄','街坊药房','西关饼家'];
  const glass=c.createLinearGradient(0,53,0,245);
  glass.addColorStop(0,'#101719'); glass.addColorStop(.5,'#425052');glass.addColorStop(1,'#202323');
  for(let bay=0;bay<3;bay++){
    const left=bay*342;
    c.fillStyle=glass; c.fillRect(left,0,342,256);
    c.fillStyle=['#483029','#273e3b','#5b392b'][bay]; c.fillRect(left,3,342,57);
    c.fillStyle='#e1cd9f'; c.textAlign='center';c.font='600 32px "Microsoft YaHei", sans-serif';
    c.fillText(names[bay],left+171,43);
    for(let i=0;i<7;i++){
      const x=left+48*i;
      c.fillStyle='#1a1c1c';c.fillRect(x,61,6,190);
      c.fillStyle='#93938a';c.fillRect(x,61,1,190);
      c.fillStyle='#eac18175';c.fillRect(x+15,83,22,3);
      if(i!==3){
        c.fillStyle='#b0956b67';c.fillRect(x+7,185,39,30);
        c.fillStyle='#e1d5bf3b';c.fillRect(x+9,120,13,46);
      }
    }
    c.fillStyle='#171c1e'; c.fillRect(left,102,342,5);c.fillRect(left,239,342,17);
  }
  const map=new THREE.Texture(canvas);map.needsUpdate=true;map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=2;
  const storefront = new THREE.MeshStandardMaterial({map,roughness:.38,metalness:.13});
  const ledge = new THREE.MeshStandardMaterial({color:0x827c70,roughness:.84});
  const rows = [104,125,148,173,196,219,244];
  for (const side of [1,-1]) {
    // Keep the heritage forecourts and Tianhuan's pedestrian axis open.
    const lots=side>0 ? rows : cbd ? [34,58,105,131,155,179,204] : [165,189,212,237];
    for(const [i,dx] of lots.entries()){
      const x=ex+dx,z=ez+side*(front+8.5+(i%3)*1.4);
      const w=18,d=12;
      // Reject lots that straddle a registered ground-floor boundary.
      const busy=collision.segments().some(s=>s.enabled!==false && (s.y1??Infinity)>.2 && (s.y0??-Infinity)<2 &&
        Math.min(s.ax,s.bx)<x+w/2+.6 && Math.max(s.ax,s.bx)>x-w/2-.6 &&
        Math.min(s.az,s.bz)<z+d/2+.6 && Math.max(s.az,s.bz)>z-d/2-.6);
      if(busy) continue;
      const h=(cbd?7:station==='DSK'?3:4)*3.2+3.2*((i*7+dx)%4);
      const skin=station==='DSK' || (station==='XL' && i%3===1)?'brick':cbd?(i%3===1?'office':'retail'):'housing';
      const block=districtTower(scene,skin,x,z,w,h,d,i,i%2===0);
      block.castShadow=true;
      collision.addBox(x,z,w,d,0,0,h);
      const face=z-side*(d/2+.035);
      const windows=new THREE.Mesh(new THREE.PlaneGeometry(w-.2,3.2),storefront);
      windows.position.set(x,1.78,face); windows.rotation.y=side>0?Math.PI:0;
      windows.receiveShadow=true;scene.add(windows);
      for(const y of (i%2===0?[3.42]:[3.42,h+.1])){
        const slab=new THREE.Mesh(new THREE.BoxGeometry(w+.35,.28,y>4?d+.5:1.32),ledge);
        slab.position.set(x,y,y>4?z:face);slab.castShadow=slab.receiveShadow=true;scene.add(slab);
      }
    }
  }
}
