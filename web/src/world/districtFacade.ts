import * as THREE from 'three';

type Skin = 'office' | 'housing' | 'brick';
// Four floors per repeat. Material and gloss use the same window mask.
function facade(skin: Skin) {
  const office = skin === 'office', brick = skin === 'brick';
  const channel = () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    return canvas.getContext('2d')!;
  };
  const c = channel(), gloss = channel();
  let seed = 735;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  const rect = (color:string,x:number,y:number,w:number,h:number) => {
    c.fillStyle = color; c.fillRect(x,y,w,h);
  };
  rect(office ? '#455967' : brick ? '#a56750' : '#bcb6a6',0,0,512,512);
  gloss.fillStyle = '#e1e1e1'; gloss.fillRect(0,0,512,512);
  for(let y=0;y<512;y+=brick?4:16) {
    for(let x=brick && y%8 ? -6 : 0;x<512;x+=brick?12:32) {
      rect('rgba(42,30,23,.18)',x,y,brick?12:32,.7);
      rect(random()>.48?'rgba(252,240,220,.08)':'rgba(35,29,25,.08)',x,y,brick?11:31,brick?3:15);
    }
  }
  for(let y=0;y<512;y+=128) {
    rect('#29232260',0,y,512,5);
    rect('#efe6d69c',0,y+124,512,4);
    for(let x=0;x<512;x+=128) {
      const a=x+(office?1:17), b=y+(office?2:25), w=office?126:91, h=office?104:71;
      rect('#282b2bd4',a-3,b-4,w+6,h+9);
      const grad=c.createLinearGradient(a,b,a,b+h);
      grad.addColorStop(0,office?'#56768b':'#242c30');
      grad.addColorStop(1,office?'#98bad1':'#627071');
      c.fillStyle=grad; c.fillRect(a,b,w,h);
      gloss.fillStyle=office?'#313131':'#494949'; gloss.fillRect(a,b,w,h);
      for(let j=0;j<3;j++){
        const u=a+j*w/3;
        rect(random()>.6?'#cdd6d62b':'#111b2852',u,b,w/3,h);
        if(random()>(office ? .91 : .65)) rect('#dddbcc66',u,b,w/3,h*(.2+random()*.66));
        rect(office?'#354550':'#858275',u,b,2,h);
        rect('#e1dfd7a0',u+2,b,1,h);
      }
      rect('#394449',a,b+h*.29,w,2);
      rect('#ffffff49',a,b+h*.29+2,w,1);
      if (office) {
        // Vertical glazing bars continue across the spandrel.

        rect('#a0bdcb',a,b+105,w,2);
        for(let k=0;k<3;k++)rect('#7893a5',a+k*w/3,b,2,127);
      }
      if(!office) {
        // Deep reveals, head flashing and rain marks below the sill.
        const recess=c.createLinearGradient(0,b,0,b+19);
        recess.addColorStop(0,'#081419ae'); recess.addColorStop(1,'#13222c00');
        c.fillStyle=recess;c.fillRect(a,b,w,19);
        rect('#151b21a6',a,b,4,h);
        rect('#f5ebd77a',a+w-2,b,2,h);
        for(const edge of [a,a+w-7]){
          const runoff=c.createLinearGradient(0,b+h,0,b+h+29);
          runoff.addColorStop(0,'#3f321b5e'); runoff.addColorStop(1,'#4a402400');
          c.fillStyle=runoff;c.fillRect(edge,b+h,7,29);
        }
        if(brick){
          c.beginPath();c.arc(a+w/2,b+15,w/2+3,Math.PI,Math.PI*2);
          c.lineTo(a+w+3,b+18);c.lineTo(a-3,b+18);c.closePath();
          c.fillStyle='#422f27';c.fill();c.strokeStyle='#d5b992';c.lineWidth=4;c.stroke();
          for(let k=-2;k<=2;k++){
            const xx=k*14;
            rect('#947865',a+w/2+xx,b+15-Math.sqrt(42*42-xx*xx),2,Math.sqrt(42*42-xx*xx));
          }
        }
        rect('#4e453ba6',a-5,b+h+4,w+10,6);
        rect('#d9d1c2',a-6,b+h+1,w+12,4);
        if(random()>.5){
          for(let k=0;k<w;k+=6) rect('#171e219c',a+k,b,1,h);
          rect('#262724',a,b+h*.68,w,2);
        }
        if(random()>.45){
          rect('#46382c80',a+61,b+h+11,36,23);
          rect('#dad4c7',a+59,b+h+8,35,21);
          c.beginPath(); c.arc(a+70,b+h+18,8,0,Math.PI*2); c.fillStyle='#68655c'; c.fill();
          for(let j=0;j<5;j++)rect('#beb8a890',a+62,b+h+11+j*3,16,1);
        }
      }
    }
  }
  if(!office){
    for(let i=0;i<5200;i++){
      const x=random()*512,y=random()*512;
      rect(random()<.5?'#291c1524':'#f6f3d921',x,y,1+random()*1.4,random()*2.2);
    }
  }
  // Low-frequency weathering across multiple bays; avoid a uniformly tinted wall.
  for(let y=0;y<512;y+=128){
    const shade=c.createLinearGradient(0,y,0,y+128);
    shade.addColorStop(0,office?'#101e2910':'#22190964');
    shade.addColorStop(.18,'#33312b05'); shade.addColorStop(1,'#10182021');
    c.fillStyle=shade;c.fillRect(0,y,512,128);
  }
  for(let j=0;j<500;j++)rect('#281b1109',random()*512,random()*512,1+random()*3,random()*60);
  const tex=(ctx:CanvasRenderingContext2D)=>{
    const map=new THREE.Texture(ctx.canvas); // Immutable atlas, eligible for static batching.
    map.needsUpdate=true;
    map.wrapS=map.wrapT=THREE.RepeatWrapping; map.anisotropy=2;
    return map;
  };
  const map=tex(c); map.colorSpace=THREE.SRGBColorSpace;
  const roughnessMap=tex(gloss);
  return new THREE.MeshStandardMaterial({map,roughnessMap,roughness:1,vertexColors:true,
    bumpMap:roughnessMap,bumpScale:.018,metalness:office ? .29 : .035,envMapIntensity:office?1.2:.54});
}

// Share the atlases within a district, never across independently disposed scenes.
const roofCache = new WeakMap<THREE.Scene,THREE.MeshStandardMaterial>();
const libraries = new WeakMap<THREE.Scene,Map<Skin,THREE.MeshStandardMaterial>>();
export function districtTower(scene:THREE.Scene, skin:Skin, x:number,z:number,w:number,h:number,d:number,variant:number, rooftop=false) {
  let materials=libraries.get(scene);
  if(!materials) libraries.set(scene,materials=new Map());
  const mat=materials.get(skin) ?? facade(skin);
  materials.set(skin,mat);
  const geo=new THREE.BoxGeometry(w,h,d,4,6,4);
  const {position,normal,uv}=geo.attributes;
  const rgb=new THREE.BufferAttribute(new Float32Array(position.count*3),3);
  const floors=Math.max(1,Math.round(h/(skin==='office'?3.85:3.15)));
  const tone=new THREE.Color((skin==='office'?[0xaac8e4,0xc8ddeb,0x99b5cf]:[0xf1e3d2,0xe1ded7,0xcfc8b9])[variant%3]);
  for(let i=0;i<position.count;i++){
    const height=position.getY(i)/h+.5;
    const side=normal.getX(i)!==0;
    const horizontal = side ? position.getZ(i)/d : position.getX(i)/w;
    const sheen = skin === 'office' ? .94+.19*Math.cos(horizontal*6+variant) : 1;
    const exposure = .91+.09*Math.sin(variant+horizontal*5+height*3);
    const brightness=(.39+.61*Math.sqrt(height))*(side ? .83 : 1)*sheen*exposure;
    rgb.setXYZ(i,tone.r*brightness,tone.g*brightness,tone.b*brightness);
    if(normal.getY(i)) uv.setXY(i,.002,.002);
    else uv.setXY(i,uv.getX(i)*Math.round((side?d:w)/3.3)/4+.25*(variant%4),height*floors/4);
  }
  geo.setAttribute('color',rgb);
  const block=new THREE.Mesh(geo,mat);
  block.position.set(x,h/2+.12,z); block.receiveShadow=true;
  scene.add(block);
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
    const lots=side>0 ? rows : cbd ? [12,34,105,131,155,179,204] : [165,189,212,237];
    for(const [i,dx] of lots.entries()){
      const x=ex+dx,z=ez+side*(front+8.5+(i%3)*1.4);
      const w=18,d=12;
      // Reject lots that straddle a registered ground-floor boundary.
      const busy=collision.segments().some(s=>s.enabled!==false && (s.y1??Infinity)>.2 && (s.y0??-Infinity)<2 &&
        Math.min(s.ax,s.bx)<x+w/2+.6 && Math.max(s.ax,s.bx)>x-w/2-.6 &&
        Math.min(s.az,s.bz)<z+d/2+.6 && Math.max(s.az,s.bz)>z-d/2-.6);
      if(busy) continue;
      const h=(cbd?7:station==='DSK'?3:4)*3.2+3.2*((i*7+dx)%4);
      const skin=station==='DSK' || (station==='XL' && i%3===1)?'brick':cbd && i%3===1?'office':'housing';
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
