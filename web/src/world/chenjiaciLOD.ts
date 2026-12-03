import * as THREE from 'three';

export type LODWall = { ax:number; az:number; bx:number; bz:number };
export type LODFloor = { x0:number; x1:number; z0:number; z1:number; h:number };
export type LODCompound = { group: THREE.Group; walls: LODWall[]; floors: LODFloor[] };

function canvasTex(draw: (g: CanvasRenderingContext2D) => void, repeat = 1) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function buildCJCCompoundLOD(): LODCompound {
  const group = new THREE.Group();
  const walls: LODWall[] = [];
  const floors: LODFloor[] = [];
  const brick = new THREE.MeshStandardMaterial({ color: 0x8a877a, roughness: .93, map: canvasTex((g) => {
    g.fillStyle = '#77776d'; g.fillRect(0,0,512,512);
    for (let y=0;y<512;y+=22) for (let x=-40;x<512;x+=44) { const off=(y/22)%2?22:0; const v=118+Math.random()*30; g.fillStyle='rgb('+v+','+(v+1)+','+(v-5)+')'; g.fillRect(x+off+1,y+1,42,20); g.fillStyle='rgba(45,45,40,.28)'; g.fillRect(x+off,y+21,44,2); }
  }, 3) });
  const tile = new THREE.MeshStandardMaterial({ color: 0x5a6864, roughness: .85, map: canvasTex((g) => {
    g.fillStyle='#465551'; g.fillRect(0,0,512,512);
    for (let y=0;y<512;y+=20) { g.fillStyle=(y/20)%2?'#53635f':'#3f514d'; g.fillRect(0,y,512,18); g.fillStyle='rgba(20,28,26,.45)'; g.fillRect(0,y+18,512,2); }
    for (let x=0;x<512;x+=16) { g.fillStyle='rgba(15,24,22,.25)'; g.fillRect(x,0,2,512); }
  }, 6) });
  const red = new THREE.MeshStandardMaterial({ color: 0x8b2c22, roughness: .72 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a5b38, roughness: .8, emissive: 0x2a170b, emissiveIntensity: .35 });
  const stone = new THREE.MeshStandardMaterial({ color: 0x8e8a7d, roughness: .95 });
  const grass = new THREE.MeshStandardMaterial({ color: 0x4f6c45, roughness: 1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x241a12, roughness: .9 });
  const ceiling = new THREE.MeshStandardMaterial({ color: 0xd8c6a6, roughness: .92, emissive: 0x6b5135, emissiveIntensity: .38 });
  const plaster = new THREE.MeshStandardMaterial({ color: 0xcbbda4, roughness: .95 });
  const lantern = new THREE.MeshStandardMaterial({ color: 0xffd39a, emissive: 0xff9f45, emissiveIntensity: 1.1, roughness: .5 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xa27a32, roughness: .55, metalness: .2 });
  const plaqueMat = (text:string) => {
    const c=document.createElement('canvas'); c.width=512; c.height=144; const g=c.getContext('2d')!;
    g.fillStyle='#241a10'; g.fillRect(0,0,512,144); g.strokeStyle='#b58a3e'; g.lineWidth=10; g.strokeRect(10,10,492,124);
    g.fillStyle='#e8c87a'; g.font='bold 82px KaiTi, STKaiti, serif'; g.textAlign='center'; g.textBaseline='middle'; g.fillText(text,256,78);
    const tx=new THREE.CanvasTexture(c); tx.colorSpace=THREE.SRGBColorSpace; tx.anisotropy=4;
    return new THREE.MeshStandardMaterial({ map:tx, side:THREE.DoubleSide, roughness:.72 });
  };
  const box = (w:number,h:number,d:number,x:number,y:number,z:number,mat:THREE.Material) => { const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat); m.position.set(x,y,z); m.castShadow=m.receiveShadow=true; group.add(m); return m; };
  const plane = (w:number,d:number,x:number,y:number,z:number,mat:THREE.Material) => { const m=new THREE.Mesh(new THREE.PlaneGeometry(w,d),mat); m.rotation.x=-Math.PI/2; m.position.set(x,y,z); m.receiveShadow=true; group.add(m); };
  const wall = (ax:number,az:number,bx:number,bz:number)=>walls.push({ax,az,bx,bz});
  const roof = (w:number,d:number,x:number,z:number,eave:number,rise:number,base=0) => {
    const slope = new THREE.BoxGeometry(w, .22, Math.hypot(d/2, rise));
    for (const s of [-1,1]) {
      const m = new THREE.Mesh(slope, tile); m.rotation.x = s*Math.atan2(rise, d/2); m.position.set(x, base+eave+rise/2, z+s*d/4); m.castShadow=m.receiveShadow=true; group.add(m);
    }
    box(w+.4,.24,.5,x,base+eave+rise+.05,z,wood);
    for (const sx of [-1,1]) { const g=new THREE.Mesh(new THREE.CylinderGeometry(.16,.16,1.2,6),wood); g.rotation.z=Math.PI/2; g.position.set(x+sx*(w/2+.1),base+eave+rise+.15,z); group.add(g); }
  };
  const gable = (w:number,x:number,z:number,eave:number,rise:number) => {
    const shape = new THREE.Shape(); shape.moveTo(-w/2,0); shape.lineTo(w/2,0); shape.lineTo(0,rise); shape.closePath();
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), brick); m.position.set(x, eave, z); group.add(m);
  };
  const hall = (cx:number, cz:number, w=24, d=12, h=6.5, ridge=10.4, doors=true) => {
    const zf=cz+d/2, zb=cz-d/2, x0=cx-w/2, x1=cx+w/2, door=1.7;
    box(w,.5,d,cx,.25,cz,stone);
    // front/back walls with door gaps
    const frontSeg=(w/2-door);
    box(frontSeg,h-0.5,.6,cx-(door+frontSeg/2),.5+(h-.5)/2,zf-.3,brick);
    box(frontSeg,h-0.5,.6,cx+(door+frontSeg/2),.5+(h-.5)/2,zf-.3,brick);
    box(door*2,1.9,.6,cx,4.55,zf-.3,plaster);
    const backSeg=(w/2-door);
    box(backSeg,h-.5,.6,cx-(door+backSeg/2),.5+(h-.5)/2,zb+.3,brick);
    box(backSeg,h-.5,.6,cx+(door+backSeg/2),.5+(h-.5)/2,zb+.3,brick);
    box(door*2,1.9,.6,cx,4.55,zb+.3,plaster);
    for (const sx of [-1,1]) box(.6,d,h-.5,cx+sx*(w/2-.3),.5+(h-.5)/2,cz,brick);
    // floor/ceiling
    box(w-1,.08,d-1,cx,.54,cz,stone); box(w+1,.14,d+1,cx,5.42,cz,ceiling);
    for (const sx of [-1,1]) box(.06,4.0,d-1.2,cx+sx*(w/2-.34),2.55,cz,plaster);
    for (const zz of [-d/3,0,d/3]) box(w-1.4,.18,.22,cx,5.28,cz+zz,wood);
    for (const sx of [-1,1]) { const lm=new THREE.Mesh(new THREE.SphereGeometry(.22,8,6),lantern); lm.position.set(cx+sx*3.2,4.55,cz); group.add(lm); }
    // columns and beams
    for (const sx of [-1,1]) for (const p of [-.28,.08,.42]) { const c=box(.32,h-1,.32,cx+sx*(w/2-1.2),.5+(h-1)/2,cz+p*d,red); c.castShadow=true; }
    box(w-.8,.45,.35,cx,h-.15,zf-.45,red);
    // rear screen with central opening
    for (const sx of [-1,1]) box(2.2,3.6,.18,cx+sx*4.2,2.8,zb+.55,wood);
    // door portal
    for (const sx of [-1,1]) box(.28,3.7,.3,cx+sx*1.75,2.35,zf+.02,wood);
    box(3.8,.3,.3,cx,4.1,zf+.02,wood);
    // transom panels over both door heads
    box(2.9,.58,.08,cx,4.35,zf-.62,wood);
    box(2.9,.58,.08,cx,4.35,zb+.62,wood);
    for(const xx of [-1.2,-.6,0,.6,1.2]) { box(.045,.52,.1,cx+xx,4.35,zf-.67,plaster); box(.045,.52,.1,cx+xx,4.35,zb+.67,plaster); }
    // open timber door leaves, parked against jambs
    for(const sx of [-1,1]) for(const zz of [zf,zb]) {
      const leaf = box(1.30,3.10,.08,cx+sx*0.92,2.10,zz+(zz>cz?-.42:.42),wood);
      leaf.rotation.y = sx*(zz>cz?1.02:-1.02);
      for(const k of [-.42,-.14,.14,.42]) { const bar=new THREE.Mesh(new THREE.BoxGeometry(.04,2.95,.03),plaster); bar.position.set(k*1.25,0,.055); leaf.add(bar); }
    }
    // warm interior fill
    for (const sx of [-1,1]) { const lamp = new THREE.PointLight(0xffd39a, 70, 24, 2); lamp.position.set(cx+sx*5,4.1,cz); group.add(lamp); }
    // simple interior: altar/cases/benches
    box(3.0,.8,.7,cx-4.4,1.0,cz+d/2-2.0,wood); box(3.2,.1,.8,cx-4.4,1.45,cz+d/2-2.0,gold);
    for (const sx of [-1,1]) { box(1.2,1.8,1.0,cx+sx*(w/2-2),1.3,cz-1.0,wood); box(1.1,1.1,.9,cx+sx*(w/2-2),2.1,cz-1.0,stone); }
    for (const sx of [-1,1]) {
      box(2.0,.16,.45,cx+sx*4.6,.82,cz+1.2,wood);
      for (const dx of [-.72,.72]) box(.12,.30,.12,cx+sx*4.6+dx,.68,cz+1.2,wood);
    }
    roof(w+2.4,d+2.2,cx,cz,h,ridge-h);
    gable(w,cx,zb+.31,h,ridge-h); gable(w,cx,zf-.31,h,ridge-h);
    // collision: front/back with doors, sides
    wall(x0,zf,cx-door,zf); wall(cx+door,zf,x1,zf);
    wall(x0,zb,cx-door,zb); wall(cx+door,zb,x1,zb);
    wall(x0,zf,x0,zb); wall(x1,zf,x1,zb);
    floors.push({x0:x0+.2,x1:x1-.2,z0:zb+.2,z1:zf-.2,h:.55});
  };
  const sideHall = (cx:number, cz:number, rot:number, label?:string) => {
    // build in local, then rotate group? use a subgroup transformed
    const g=new THREE.Group(); g.position.set(cx,0,cz); g.rotation.y=rot; group.add(g);
    const w=10,d=8,h=5.0,ridge=7.2,zf=d/2,zb=-d/2,door=1.2;
    const add=(w0:number,h0:number,d0:number,x0:number,y0:number,z0:number,m:THREE.Material)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(w0,h0,d0),m);mesh.position.set(x0,y0,z0);mesh.castShadow=mesh.receiveShadow=true;g.add(mesh);return mesh;};
    add(w,.45,d,0,.225,0,stone);
    add(w/2-door,h,.5,-(door+w/2-door/2),h/2+.45,zf-.25,brick); add(w/2-door,h,.5,(door+w/2-door/2),h/2+.45,zf-.25,brick);
    add(door*2,1.6,.5,0,4.2,zf-.25,brick); add(w/2-door,.5,h,-(door+(w/2-door)/2),h/2+.45,zb+.25,brick); add(w/2-door,.5,h,(door+(w/2-door)/2),h/2+.45,zb+.25,brick); add(door*2,.5,1.6,0,4.2,zb+.25,brick);
    for(const sx of [-1,1]) add(.5,d,h,sx*(w/2-.25),h/2+.45,0,brick);
    add(w-.8,.08,d-.8,0,.5,0,stone); add(w+1,.14,d+1,0,4.94,0,ceiling);
    for(const sx of [-1,1]) add(.05,3.4,d-1,sx*(w/2-.28),2.3,0,plaster);
    for(const zz of [-2.2,0,2.2]) add(w-.9,.14,.18,0,4.8,zz,wood);
    const lamp = new THREE.PointLight(0xffd39a, 55, 18, 2); lamp.position.set(0,3.8,0); g.add(lamp);
    for(const sx of [-1,1]) { const lm=new THREE.Mesh(new THREE.SphereGeometry(.18,8,6),lantern); lm.position.set(sx*2.0,4.3,0); g.add(lm); }
    for(const sx of [-1,1]) add(.26,h-.8,.26,sx*(w/2-1),h/2+.45,0,red);
    if(label) { const pq=new THREE.Mesh(new THREE.PlaneGeometry(1.45,.38),plaqueMat(label)); pq.position.set(0,4.42,zf+.02); g.add(pq); }
    // door frame anchors the brick head above the opening
    for(const sx of [-1,1]) add(.20,3.35,.34,sx*(door+.12),1.85,zf-.02,wood);
    add(door*2+.55,.28,.38,0,3.42,zf-.02,wood);
    const canopy=new THREE.Mesh(new THREE.BoxGeometry(door*2+1.5,.16,1.25),tile); canopy.position.set(0,3.62,zf+.42); canopy.rotation.x=.16; canopy.castShadow=true; g.add(canopy);
    // two open timber leaves, parked against the jambs
    for(const sx of [-1,1]) {
      const leaf=new THREE.Mesh(new THREE.BoxGeometry(.94,2.75,.08),wood);
      leaf.position.set(sx*.92,1.82,zf-.38); leaf.rotation.y=sx*1.05; leaf.castShadow=true; g.add(leaf);
      for(const k of [-.33,-.11,.11,.33]) { const bar=new THREE.Mesh(new THREE.BoxGeometry(.04,2.6,.03),plaster); bar.position.set(k*1.25,0,.055); leaf.add(bar); }
    }
    add(door*2-.75,.42,.08,0,3.92,zf-.54,wood);
    for(const k of [-.62,-.31,0,.31,.62]) add(.045,.38,.1,k,3.92,zf-.60,plaster);
    // LOD side-hall roof: closed shallow cap above a full ceiling (no sky gaps)
    add(w-.1,.12,d-.1,0,5.0,0,ceiling);
    add(w+1.6,.16,d+1.6,0,5.12,0,tile);
    // frieze band closes the ceiling/roof edge
    for(const sz of [-1,1]) add(w+.3,.85,.26,0,5.42,sz*(d/2-.0),brick);
    for(const sx of [-1,1]) add(.26,.85,d+.3,sx*(w/2-.0),5.42,0,brick);
    // collision in local -> world transform
    const c=Math.cos(rot),s=Math.sin(rot);
    const seg=(ax:number,az:number,bx:number,bz:number)=>wall(cx+ax*c+az*s,cz-ax*s+az*c,cx+bx*c+bz*s,cz-bx*s+bz*c);
    seg(-w/2, zf, -door, zf); seg(door,zf,w/2,zf); seg(-w/2,zb,w/2,zb); seg(-w/2,zf,-w/2,zb); seg(w/2,zf,w/2,zb);
    const fc=Math.cos(rot),fs=Math.sin(rot); const pts=[[-w/2+.2,-d/2+.2],[w/2-.2,-d/2+.2],[w/2-.2,d/2-.2],[-w/2+.2,d/2-.2]].map(([x,z])=>[cx+x*fc+z*fs,cz-x*fs+z*fc]);
    floors.push({x0:Math.min(...pts.map(p=>p[0])),x1:Math.max(...pts.map(p=>p[0])),z0:Math.min(...pts.map(p=>p[1])),z1:Math.max(...pts.map(p=>p[1])),h:.5});
  };
  // gate wall with rectangular/arched opening
  // gate wall split around the 3.4m opening
  box(7.3,4.2,.8,-5.35,2.1,0,brick); box(7.3,4.2,.8,5.35,2.1,0,brick);
  box(3.4,1.2,.8,0,3.6,0,brick);
  plane(3.2,2.0,0,.04,-1.0,stone);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.7,.22,6,18,Math.PI),stone); ring.position.set(0,3.0,0.45); group.add(ring);
  box(18,.5,1.3,0,4.35,0,tile); box(18,.18,.5,0,4.65,0,wood);
  wall(-9,0,-1.7,0); wall(1.7,0,9,0);
  floors.push({x0:-1.7,x1:1.7,z0:-.6,z1:.6,h:.08});
  // gate tower
  box(6.4,1.6,3.2,0,5.3,-.2,brick); roof(7.6,4.4,0,-.2,6.1,2.0,0);
  // gate wings
  for(const sx of [-1,1]) sideHall(sx*14,-1,0,sx>0?'门房':'门房');
  // central axis
  hall(0,-10,24,12,6.5,10.4); hall(0,-35,24,12,6.5,10.4); hall(0,-63,26,14,6.8,10.8);
  // rear ear rooms
  for(const sx of [-1,1]) sideHall(sx*15,-66,0,'耳房');
  // plaques on the three central halls, exterior and interior faces (no mirrored backside)
  for(const [text,zf] of [['陈氏书院',-4],['聚贤堂',-29],['后座',-56]] as const) {
    for(const side of [1,-1]) {
      const z = side>0 ? zf+.075 : zf-.86;
      const bz = side>0 ? zf+.025 : zf-.81;
      box(3.0,1.25,.10,0,4.58,bz,wood);
      const pq=new THREE.Mesh(new THREE.PlaneGeometry(2.65,.72),plaqueMat(text));
      pq.position.set(0,4.58,z); if(side<0) pq.rotation.y=Math.PI; group.add(pq);
    }
  }
  // side halls
  for(const sx of [-1,1]) for(const z of [-20,-48]) sideHall(sx*20,z,sx>0?-Math.PI/2:Math.PI/2, sx<0?'东厅':'西厅');
  // courtyards
  plane(24,14,0,.02,-22,grass); plane(24,14,0,.02,-48,grass);
  plane(4.2,64,0,.03,-26,stone);
  // perimeter walls
  box(.7,3.2,70,-28,1.6,-31,brick); box(.7,3.2,70,28,1.6,-31,brick); box(56,.7,3.2,0,1.6,-70,brick);
  return {group,walls,floors};
}
