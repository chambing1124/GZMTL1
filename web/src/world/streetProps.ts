import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const rnd = (seed: number) => { let s = seed * 9301 + 49297; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); };

// scripts/06_leaf_card.py packs an opaque bark strip to the right of the canopy.
export function leafCardGeometry(full=false) {
  // A shallow convex crown avoids razor-thin silhouettes at grazing angles.
  const plane = new THREE.PlaneGeometry(1, 1, 3, 3);
  const pos=plane.getAttribute('position');
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i),y=pos.getY(i);
    pos.setZ(i,.16-.56*x*x-.33*y*y);
  }
  plane.computeVertexNormals();
  const uv = plane.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (full?1:.9));
  return plane;
}

export function addStreetTrees(scene: THREE.Scene, points: Array<[number, number]>, seed = 3, canopyScale = 1, foliage?: THREE.Texture, facing?: number, bough?:THREE.Texture) {
  const r = rnd(seed);
  const trunkGeo = new THREE.CylinderGeometry(.11,.17,2.4,9,6);
  trunkGeo.translate(0,1.2,0);
  const bark=trunkGeo.getAttribute('position');
  for(let i=0;i<bark.count;i++) {
    const y=bark.getY(i);
    const flare=1+.55*Math.exp(-4*y);
    bark.setXYZ(i,bark.getX(i)*flare+.048*Math.sin(2.8*y),y,bark.getZ(i)*flare+.033*Math.sin(4*y));
  }
  trunkGeo.computeVertexNormals();
  if (foliage) {
    const uv=trunkGeo.getAttribute('uv');
    for(let i=0;i<uv.count;i++) uv.setX(i,.939+.044*uv.getX(i));
  }
  const crownGeo = new THREE.IcosahedronGeometry(0.95, 1); crownGeo.scale(1, 1.2, 1); crownGeo.translate(0, 3.25, 0);
  const trunk = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: foliage ? 0xeee1d2 : 0x5a4632, map: foliage, roughness: 0.95 }), points.length);
  const crown = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: 0x3f5a35, roughness: 0.9 }), points.length);
  const m = new THREE.Matrix4();
  points.forEach(([x, z], i) => {
    const s = (0.82 + r() * 0.43) * canopyScale;
    m.compose(new THREE.Vector3(x, 0.02, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * Math.PI), new THREE.Vector3(s, s, s));
    trunk.setMatrixAt(i, m); crown.setMatrixAt(i, m);
  });
  trunk.castShadow = crown.castShadow = true; trunk.receiveShadow = crown.receiveShadow = true;
  trunk.instanceMatrix.needsUpdate = true; crown.instanceMatrix.needsUpdate = true;
  scene.add(trunk);
  if (!foliage) { scene.add(crown); return; }
  const leaves = new THREE.MeshStandardMaterial({
    map: bough??foliage, color: bough?0xa7afa7:0xcdc5ae, emissiveMap:bough??foliage, emissive:bough?0xa9a490:0x4f5642, emissiveIntensity:bough?.83:.34, side: THREE.DoubleSide, alphaTest: bough?.39:.61, roughness: 0.85
  });
  const layers = facing ? 24 : 13;
  const cards = new THREE.InstancedMesh(leafCardGeometry(!!bough), leaves, points.length * layers);
  const branchMaterial = new THREE.MeshStandardMaterial({ color: 0x584535, roughness:.92 });
  const wood = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07,0.14,2,7), branchMaterial, points.length * 15);
  const sprays = facing && !bough ? makeLeafSprays(points.length,seed) : undefined;
  const axis = new THREE.Vector3(0,1,0);
  points.forEach(([x,z],i) => {
    trunk.getMatrixAt(i,m);
    const scale = m.getMaxScaleOnAxis();
    const lean = (r()-.5)*.78;
    for (let j = 0; j < layers; j++) {
      const a = j*2.4+i+r()*.38;
      const t = j/(layers-1);
      const spread = (.53+r()*1.23)*(1-.56*t*t)*scale;
      const pos = new THREE.Vector3(x + lean*t + Math.cos(a)*spread, (2.55+t*2.07+r()*.72)*scale, z + Math.sin(a)*spread);
      if (j < 5) {
        const base = new THREE.Vector3(x,(1.45+.17*j)*scale,z);
        const delta = pos.clone().sub(base);
        wood.setMatrixAt(i*15+j,m.compose(base.lerp(pos,.5), new THREE.Quaternion().setFromUnitVectors(axis,delta.clone().normalize()),
          new THREE.Vector3(.44,delta.length()*.5,.51)));
      }
      // Forks reach the individual leaf clusters, leaving daylight between them.
      if(j<10){
        const fork = new THREE.Vector3(x,(1.8+.04*j)*scale,z);
        fork.x+=Math.sin(a)*.035;
        fork.z-=Math.cos(a)*.035;
        const delta=pos.clone().sub(fork);
        wood.setMatrixAt(i*15+5+j,m.compose(fork.lerp(pos,.5),
          new THREE.Quaternion().setFromUnitVectors(axis,delta.clone().normalize()),
          new THREE.Vector3(.24,delta.length()*.5,.24)));
      }
      if(sprays && j%2===0){
        const reach=.35*scale;
        const end=pos.clone().add(new THREE.Vector3(Math.cos(a)*reach,.04,Math.sin(a)*reach));
        sprays.setMatrixAt(i*17+j/2,m.compose(end,new THREE.Quaternion().setFromEuler(
          new THREE.Euler(Math.sin(a)*.52,a,Math.cos(a)*.36)),new THREE.Vector3(scale,scale,scale)));
      }
      const width = (facing ? 1.51+r()*1.08 : 1.43+r()*.81)*scale;
      cards.setMatrixAt(i*layers+j,m.compose(pos,new THREE.Quaternion().setFromEuler(new THREE.Euler(.76*r()-.38,Math.PI/2-a,.94*r()-.47)),
        new THREE.Vector3(width,width*(.72+r()*.27),1)));
      const tint = new THREE.Color(0x929680).lerp(new THREE.Color(0xffefd0),Math.min(1,t+.14*r()));
      cards.setColorAt(i*layers+j,tint);
    }
  });
  if (facing) {
    if(sprays){sprays.receiveShadow=true;scene.add(sprays);}
    // Dappled contact under the canopy remains visible when shadow maps are disabled.
    const c=document.createElement('canvas'); c.width=c.height=128;
    const ctx=c.getContext('2d')!;
    for(let i=0;i<340;i++){
      const a=r()*Math.PI*2, radius=Math.sqrt(r())*52;
      const u=64+Math.cos(a)*radius,v=64+Math.sin(a)*radius;
      const g=ctx.createRadialGradient(u,v,0,u,v,11);
      g.addColorStop(0,'rgba(22,30,43,.33)'); g.addColorStop(1,'rgba(22,30,43,0)');
      ctx.fillStyle=g; ctx.fillRect(u-11,v-11,22,22);
    }
    const shade = new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false,opacity:.49});
    for(const [x,z] of points){
      const patch=new THREE.Mesh(new THREE.PlaneGeometry(6.3,3.2),shade);
      patch.rotation.x=-Math.PI/2;patch.position.set(x-1.1,.324,z-.42*facing);scene.add(patch);
    }
  }
  cards.castShadow = cards.receiveShadow = wood.castShadow = wood.receiveShadow = true;
  scene.add(cards,wood);
}

function carGeo(color: number, kind: 'sedan' | 'suv' | 'van' = 'sedan') {
  const dims = kind === 'van' ? { w: 2.0, bh: 1.0, bl: 4.8, cw: 1.82, ch: 0.72, cl: 3.1, cy: 1.32 } : kind === 'suv' ? { w: 1.9, bh: 0.78, bl: 4.35, cw: 1.68, ch: 0.62, cl: 2.5, cy: 1.18 } : { w: 1.8, bh: 0.55, bl: 4.1, cw: 1.5, ch: 0.52, cl: 2.0, cy: 0.98 };
  const geos: THREE.BufferGeometry[] = [];
  const body = new THREE.BoxGeometry(dims.w, dims.bh, dims.bl); body.translate(0, 0.55, 0); geos.push(body);
  const cabin = new THREE.BoxGeometry(dims.cw, dims.ch, dims.cl); cabin.translate(0, dims.cy, -0.15); geos.push(cabin);
  const g = mergeGeometries(geos)!;
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.55 }));
  const wheelGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.2, 10); wheelGeo.rotateZ(Math.PI / 2);
  const wheel = new THREE.InstancedMesh(wheelGeo, new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.85 }), 4);
  const mat = new THREE.Matrix4(); let k = 0; const wz = dims.bl * 0.31;
  for (const x of [-dims.w / 2 + 0.1, dims.w / 2 - 0.1]) for (const z of [-wz, wz]) { mat.makeTranslation(x, 0.3, z); wheel.setMatrixAt(k++, mat); }
  wheel.instanceMatrix.needsUpdate = true;
  const glass = new THREE.Mesh(new THREE.BoxGeometry(dims.cw + 0.02, dims.ch * 0.72, dims.cl + 0.02), new THREE.MeshStandardMaterial({ color: 0x17252b, roughness: 0.1, metalness: 0.45 })); glass.position.set(0, dims.cy + 0.04, -0.15);
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff1c8, emissive: 0xffd58a, emissiveIntensity: 0.9, roughness: 0.3 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x5a0f0c, emissive: 0xff2a20, emissiveIntensity: 0.6, roughness: 0.4 });
  const g2 = new THREE.Group(); g2.add(mesh, wheel, glass);
  for (const x of [-dims.w * 0.31, dims.w * 0.31]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.06), headMat); head.position.set(x, 0.58, -dims.bl / 2 - 0.01); g2.add(head);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.13, 0.05), tailMat); tail.position.set(x, 0.6, dims.bl / 2 + 0.01); g2.add(tail);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.08), new THREE.MeshStandardMaterial({ color: 0x222726, roughness: 0.5 })); mirror.position.set(x > 0 ? dims.w / 2 + 0.1 : -dims.w / 2 - 0.1, dims.cy + 0.02, -dims.cl / 2 + 0.15); g2.add(mirror);
  }
  const turnLmat = new THREE.MeshStandardMaterial({ color: 0x6b3a06, emissive: 0xff9a1f, emissiveIntensity: 0.08, roughness: 0.4 });
  const turnRmat = turnLmat.clone();
  for (const x of [-dims.w * 0.31, dims.w * 0.31]) for (const zz of [-dims.bl / 2 - 0.005, dims.bl / 2 + 0.005]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.04), x < 0 ? turnLmat : turnRmat); lamp.position.set(x, 0.5, zz); g2.add(lamp);
  }
  g2.userData.tailMats = [tailMat]; g2.userData.turnL = turnLmat; g2.userData.turnR = turnRmat;
  if (kind === 'suv') { const rail = new THREE.Mesh(new THREE.BoxGeometry(dims.cw * 0.9, 0.05, 0.06), new THREE.MeshStandardMaterial({ color: 0x34393a, roughness: 0.6 })); rail.position.set(0, dims.cy + dims.ch / 2 + 0.04, 0); g2.add(rail); }
  g2.traverse((o) => { const mm = o as THREE.Mesh; if (mm.isMesh) { mm.castShadow = true; mm.receiveShadow = true; } });
  mesh.name = 'body';
  glass.name = 'windows';
  for (const part of g2.children) part.castShadow = part === mesh;
  return g2;
}

export function addParkedCars(scene: THREE.Scene, points: Array<[number, number, number]>, collision?: import("../core/Collision").CollisionWorld) {
  const colors = [0x8b2f2b, 0x263b4a, 0xd7d3c8, 0x31383b, 0x5d6b4a];
  points.forEach(([x, z, rot], i) => { const c = carGeo(colors[i % colors.length], (['sedan', 'suv', 'van'] as const)[i % 3]); c.position.set(x, 0.22, z); c.rotation.y = rot; scene.add(c);
    if (collision) {
      const bounds = new THREE.Box3().setFromObject(c);
      collision.addBox(x, z, bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z, 0, 0, bounds.max.y);
    }
  });
}

export function addCrosswalk(scene: THREE.Scene, ex: number, ez: number, roadWidth = 14) {
  const stripes = 7; const geo = new THREE.PlaneGeometry(0.55, roadWidth * 0.86);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xe3dcc8, roughness: 0.85 }), stripes);
  const m = new THREE.Matrix4();
  for (let i = 0; i < stripes; i++) { m.makeRotationX(-Math.PI / 2); m.setPosition(ex - 3.75 + i * 1.25, 0.225, ez); mesh.setMatrixAt(i, m); }
  mesh.instanceMatrix.needsUpdate = true; mesh.receiveShadow = true; scene.add(mesh);
}

export function addManholes(scene: THREE.Scene, ex: number, ez: number) {
  const geo = new THREE.CylinderGeometry(0.38, 0.38, 0.025, 18);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x2e3232, roughness: 0.5, metalness: 0.55 }), 8);
  const m = new THREE.Matrix4();
  for (let i = 0; i < 8; i++) { m.makeTranslation(ex + 8 + i * 12, 0.211, ez + (i % 2 ? 2.6 : -2.4)); mesh.setMatrixAt(i, m); }
  mesh.instanceMatrix.needsUpdate = true; mesh.receiveShadow = true; scene.add(mesh);
}

export function addLampPosts(scene: THREE.Scene, ex: number, ez: number, count = 10, zOff = 7.2, spacing = 14) {
  const poleGeo = new THREE.CylinderGeometry(0.07, 0.09, 5.4, 8); poleGeo.translate(0, 2.7, 0);
  const armGeo = new THREE.BoxGeometry(1.1, 0.07, 0.07); armGeo.translate(0.5, 5.3, 0);
  const headGeo = new THREE.BoxGeometry(0.8, 0.12, 0.32); headGeo.translate(0.9, 5.22, 0);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3e4a4d, roughness: 0.45, metalness: 0.6 });
  // 灯头用自发光代替 PointLight：省掉逐盏实时光，像素开销与着色器重编译都随之消失
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff3d6, emissive: 0xffd28a, emissiveIntensity: 1.8, roughness: 0.35 });
  for (let i = 0; i < count; i++) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(poleGeo, poleMat), new THREE.Mesh(armGeo, poleMat), new THREE.Mesh(headGeo, headMat));
    g.position.set(ex + 6 + i * spacing, 0, ez + zOff); g.rotation.y = Math.PI; scene.add(g);
  }
}

/** Distant low-poly district: one body + parapet + window band per building, all instanced. */
export function addMovingCars(scene: THREE.Scene, ex: number, ez: number, roadWidth: number, count = 11) {
  const out: Array<{ g: THREE.Group; dir: number; speed: number; min: number; max: number; turn: number; v: number }> = [];
  const colors = [0x6b7a82, 0xc8c3b4, 0x7b3d36, 0x2f4b5c];
  for (let i = 0; i < count; i++) {
    const g = carGeo(colors[i % colors.length], (['sedan', 'suv', 'van'] as const)[i % 3]);
    const dir = i % 2 ? 1 : -1;
    g.name = 'moving-car';
    for (const light of [...g.userData.tailMats, g.userData.turnL, g.userData.turnR]) light.userData.animated = true;
    g.position.set(ex + 24 + i * 27, 0.22, ez + (dir > 0 ? -1 : 1) * (roadWidth * 0.24));
    g.rotation.y = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
    scene.add(g); out.push({ g, dir, speed: 3.6 + i * 0.45, min: ex + 8, max: ex + 260, turn: 0, v: 0 });
  }
  return out;
}

export function addFarDistrict(scene: THREE.Scene, ex: number, ez: number, wallColors: number[], seed = 7, style: 'old' | 'mixed' | 'tower' | 'industrial' | 'setback' = 'mixed', heightTier: 'low' | 'mid' | 'high' = 'mid') {
  const r = rnd(seed);
  const patterns: Record<string, number[]> = { old: [2, 0, 2, 2, 0, 2, 6], mixed: [0, 1, 2, 3, 4, 5, 6], tower: [3, 3, 3, 3, 5, 3, 4], industrial: [4, 0, 4, 6, 4, 0, 1], setback: [1, 1, 5, 1, 1, 2, 0] };
  const pattern = patterns[style];
  const bodies: Array<{ x: number; z: number; w: number; h: number; d: number; c: number; kind: number }> = [];
  for (let i = 0; i < 18; i++) for (const side of [-1, 1]) {
    const span = heightTier === 'high' ? 24 : heightTier === 'low' ? 13 : 18;
    const w = 12 + r() * 8, h = (style === 'tower' ? 16 : style === 'old' ? 8 : 10) + r() * span, d = 10 + r() * 6;
    bodies.push({ x: ex + 72 + i * 26 + (r() - 0.5) * 6, z: ez + side * (22 + (i % 3) * 6), w, h, d, c: wallColors[i % wallColors.length], kind: pattern[i % pattern.length] });
  }
  const tiered = bodies.filter((_, i) => i % 5 === 1);
  const pitched = bodies.filter((_, i) => i % 5 === 2);
  const towered = bodies.filter((_, i) => i % 7 === 3);
  const tanked = bodies.filter((_, i) => i % 7 === 4);
  const twinned = bodies.filter((_, i) => i % 7 === 5);
  const crowned = bodies.filter((_, i) => i % 7 === 6);
  const n = bodies.length;
  const bodyGeo = new THREE.BoxGeometry(1, 1, 1); bodyGeo.translate(0, 0.5, 0);
  const body = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 }), n);
  const parapetGeo = new THREE.BoxGeometry(1, 1, 1);
  const parapet = new THREE.InstancedMesh(parapetGeo, new THREE.MeshStandardMaterial({ color: 0x5d554b, roughness: 0.8 }), n);
  const bandGeo = new THREE.BoxGeometry(1, 1, 1);
  const band = new THREE.InstancedMesh(bandGeo, new THREE.MeshStandardMaterial({ color: 0x243238, roughness: 0.5, metalness: 0.2 }), n * 2);
  const m = new THREE.Matrix4(); const c = new THREE.Color(); let b = 0;
  bodies.forEach((o, i) => {
    m.compose(new THREE.Vector3(o.x, 0, o.z), new THREE.Quaternion(), new THREE.Vector3(o.w, o.h, o.d)); body.setMatrixAt(i, m); body.setColorAt(i, c.setHex(o.c));
    m.compose(new THREE.Vector3(o.x, o.h + 0.25, o.z), new THREE.Quaternion(), new THREE.Vector3(o.w + 0.5, 0.45, o.d + 0.5)); parapet.setMatrixAt(i, m);
    for (let k = 0; k < 2; k++) {
      m.compose(new THREE.Vector3(o.x, o.h * (0.38 + k * 0.24), o.z), new THREE.Quaternion(), new THREE.Vector3(o.w + 0.04, 1.1, o.d + 0.04));
      band.setMatrixAt(b++, m);
    }
  });
  // 退台：每栋楼顶再加一层收进的体块 + 檐口，远看不再是纯方盒（仍然只有 2 个 drawcall）
  const setbackTop = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), n);
  const cornice = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0x6d6459, roughness: 0.85 }), n);
  {
    let si = 0;
    for (const o of bodies) {
      const shrink = 0.62 + ((o.h * 7) % 11) / 40;
      const extra = 3 + ((o.w * 3) % 7);
      m.compose(new THREE.Vector3(o.x, o.h, o.z), new THREE.Quaternion(), new THREE.Vector3(o.w * shrink, extra, o.d * shrink));
      setbackTop.setMatrixAt(si, m);
      c.set(o.c);
      setbackTop.setColorAt(si, c);
      m.compose(new THREE.Vector3(o.x, o.h - 0.35, o.z), new THREE.Quaternion(), new THREE.Vector3(o.w + 0.7, 0.45, o.d + 0.7));
      cornice.setMatrixAt(si, m);
      si++;
    }
    setbackTop.instanceMatrix.needsUpdate = true;
    cornice.instanceMatrix.needsUpdate = true;
    if (setbackTop.instanceColor) setbackTop.instanceColor.needsUpdate = true;
    setbackTop.castShadow = true;
  }
  const tier = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 }), Math.max(1, tiered.length));
  tiered.forEach((o, i) => { m.compose(new THREE.Vector3(o.x, o.h, o.z), new THREE.Quaternion(), new THREE.Vector3(o.w * 0.72, o.h * 0.22, o.d * 0.72)); tier.setMatrixAt(i, m); tier.setColorAt(i, c.setHex(o.c)); });
  tier.instanceMatrix.needsUpdate = true; if (tier.instanceColor) tier.instanceColor.needsUpdate = true; tier.castShadow = true;
  const roofs = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 4), new THREE.MeshStandardMaterial({ color: 0x4a4038, roughness: 0.8 }), Math.max(1, pitched.length));
  pitched.forEach((o, i) => { m.compose(new THREE.Vector3(o.x, o.h + 1.45, o.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 4), new THREE.Vector3(o.w * 0.7, 2.9, o.d * 0.7)); roofs.setMatrixAt(i, m); });
  roofs.instanceMatrix.needsUpdate = true; roofs.castShadow = true;
  if (tiered.length) scene.add(tier); if (pitched.length) scene.add(roofs);
  const tower = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 }), Math.max(1, towered.length));
  towered.forEach((o, i) => { m.compose(new THREE.Vector3(o.x, o.h, o.z), new THREE.Quaternion(), new THREE.Vector3(o.w * 0.3, 3.6, o.d * 0.32)); tower.setMatrixAt(i, m); tower.setColorAt(i, c.setHex(o.c)); });
  tower.instanceMatrix.needsUpdate = true; if (tower.instanceColor) tower.instanceColor.needsUpdate = true; tower.castShadow = true;
  const tank = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.9, 0.9, 1.6, 8), new THREE.MeshStandardMaterial({ color: 0x5c554a, roughness: 0.7, metalness: 0.35 }), Math.max(1, tanked.length));
  tanked.forEach((o, i) => { m.compose(new THREE.Vector3(o.x + 1.5, o.h + 1.0, o.z - 1.2), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)); tank.setMatrixAt(i, m); });
  tank.instanceMatrix.needsUpdate = true; tank.castShadow = true;
  const twin = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), Math.max(1, twinned.length));
  twinned.forEach((o, i) => { m.compose(new THREE.Vector3(o.x, o.h, o.z), new THREE.Quaternion(), new THREE.Vector3(o.w * 0.62, 2.2, o.d * 0.62)); twin.setMatrixAt(i, m); twin.setColorAt(i, c.setHex(o.c)); });
  twin.instanceMatrix.needsUpdate = true; if (twin.instanceColor) twin.instanceColor.needsUpdate = true; twin.castShadow = true;
  const crown = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x5a5046, roughness: 0.75 }), Math.max(1, crowned.length));
  crowned.forEach((o, i) => { m.compose(new THREE.Vector3(o.x, o.h + 0.55, o.z), new THREE.Quaternion(), new THREE.Vector3(o.w * 1.14, 1.1, o.d * 1.14)); crown.setMatrixAt(i, m); });
  crown.instanceMatrix.needsUpdate = true; crown.castShadow = true;
  if (twinned.length) scene.add(twin); if (crowned.length) scene.add(crown);
  if (towered.length) scene.add(tower); if (tanked.length) scene.add(tank);
  body.instanceMatrix.needsUpdate = true; parapet.instanceMatrix.needsUpdate = true; band.instanceMatrix.needsUpdate = true;
  if (body.instanceColor) body.instanceColor.needsUpdate = true;
  body.castShadow = body.receiveShadow = true; parapet.castShadow = true;
  scene.add(body, parapet, setbackTop, cornice); // dark facade bands read as floating squares at distance; skip them
  // LOD：距离超过 260m 时只留体块与女儿墙，其余细节实例整体隐藏（10 draw → 2 draw）
  const detail = [setbackTop, cornice, tier, roofs, tower, tank, twin, crown];
  return {
    setDetail(on: boolean) { for (const m of detail) m.visible = on; },
  };
}
export function addTrafficLights(scene: THREE.Scene, ex: number, ez: number, roadWidth: number) {
  const red = new THREE.MeshStandardMaterial({ color: 0x3a0c0a, emissive: 0xff3b2f, emissiveIntensity: 0.15 });
  const green = new THREE.MeshStandardMaterial({ color: 0x0b2a16, emissive: 0x4dff8a, emissiveIntensity: 0.15 });
  for (const side of [-1, 1]) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 4.2, 8), new THREE.MeshStandardMaterial({ color: 0x3d4748, roughness: 0.5, metalness: 0.5 })); pole.position.y = 2.1; g.add(pole);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.85, 0.25), new THREE.MeshStandardMaterial({ color: 0x1e2626, roughness: 0.6 })); box.position.set(0, 4.0, 0); g.add(box);
    const r = new THREE.Mesh(new THREE.CircleGeometry(0.10, 12), red); r.position.set(0.19, 4.22, 0); r.rotation.y = Math.PI / 2; g.add(r);
    const l = new THREE.Mesh(new THREE.CircleGeometry(0.10, 12), green); l.position.set(0.19, 3.82, 0); l.rotation.y = Math.PI / 2; g.add(l);
    g.position.set(ex, 0, ez + side * (roadWidth / 2 + 1.4)); scene.add(g);
  }
  return { red, green };
}

/**
 * 街道陈设：这是"真实感"最便宜的一档——防撞柱、长椅、垃圾桶、公交站亭、盲道、路名牌。
 * 重复件一律用 InstancedMesh，整条街只多 5~6 个 drawcall。
 */
export function addStreetDressing(scene: THREE.Scene, ex: number, ez: number, roadWidth = 14, walk = 2.2, collision?: import('../core/Collision').CollisionWorld) {
  const curbZ = roadWidth / 2;
  const walkZ = curbZ + walk / 2;
  const steel = new THREE.MeshStandardMaterial({ color: 0x8d9496, roughness: 0.42, metalness: 0.65 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b3033, roughness: 0.7 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.85 });
  const leaf = new THREE.MeshStandardMaterial({ color: 0x3f7a3a, roughness: 0.9 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xd9b23a, roughness: 0.85 });
  const white = new THREE.MeshStandardMaterial({ color: 0xe8e4d8, roughness: 0.8 });

  // 1) 防撞柱：沿两侧路缘每 4m 一根
  const n = 40;
  const bollard = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.11, 0.78, 6), steel, n * 2);
  const m4 = new THREE.Matrix4();
  let k = 0;
  for (let i = 0; i < n; i++) {
    const x = ex + 4 + i * 4;
    for (const side of [-1, 1]) {
      m4.makeTranslation(x, 0.57, ez + side * (curbZ + 0.35));
      bollard.setMatrixAt(k++, m4);
      collision?.addDisc(x,ez+side*(curbZ+.35),.105,.18,.96);
    }
  }
  bollard.instanceMatrix.needsUpdate = true;
  bollard.castShadow = true; scene.add(bollard);

  // 2) 长椅：路缘内侧，4 张
  for (let i = 0; i < 4; i++) {
    const x = ex + 26 + i * 34, z = ez + (walkZ - 0.15);
    const g = new THREE.Group();
    const seat=new THREE.Mesh(new THREE.BoxGeometry(1.9,.09,.52),wood);
    seat.position.y=.45; g.add(seat);
    collision?.addBox(x,z,1.9,.52,0,.3,1.27);
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.5, 0.08), wood); back.position.set(0, 0.72, -0.22); g.add(back);
    for (const dx of [-0.78, 0.78]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.45, 0.46), dark); leg.position.set(dx, 0.23, 0); g.add(leg);
    }
    g.position.set(x, 0.3, z); g.rotation.y = Math.PI; scene.add(g);
  }

  // 3) 垃圾桶：2 个，靠柱子位置
  for (const x of [ex + 40, ex + 96]) {
    const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.8, 10), dark);
    collision?.addDisc(x,ez-walkZ+.1,.28,.2,1.06);
    bin.position.set(x, 0.6, ez - (walkZ - 0.1)); bin.castShadow = true; scene.add(bin);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.08, 10), steel);
    lid.position.set(x, 1.02, ez - (walkZ - 0.1)); scene.add(lid);
  }

  // 4) 公交站亭：离路口 40m，简化成雨棚 + 站牌 + 长凳
  {
    const bx = ex + 56, bz = ez - (walkZ + 0.1);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.12, 1.5), steel);
    roof.position.set(bx, 2.55, bz); roof.castShadow = true; scene.add(roof);
    for (const dx of [-2.3, 2.3]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.5, 0.09), steel);
      collision?.addDisc(bx+dx,bz,.06,0,2.5);
      post.position.set(bx + dx, 1.25, bz); scene.add(post);
    }
    const glass = new THREE.Mesh(new THREE.BoxGeometry(5.0, 1.6, 0.05), new THREE.MeshPhysicalMaterial({ color: 0xcfe4e8, roughness: 0.1, transparent: true, opacity: 0.25 }));
    collision?.addSegment(bx-2.5,bz-.7,bx+2.5,bz-.7,.75,2.35);
    collision?.addBox(bx,bz-.5,3.2,.4,0,.51,.59);
    glass.position.set(bx, 1.55, bz - 0.7); scene.add(glass);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.08, 0.4), wood); seat.position.set(bx, 0.55, bz - 0.5); scene.add(seat);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.1, 0.08), new THREE.MeshStandardMaterial({ color: 0x2f5f86, roughness: 0.6 }));
    sign.position.set(bx + 2.9, 2.6, bz); scene.add(sign);
  }

  // 5) 盲道：路口两侧的黄色条带
  for (const cx of [ex + 14, ex + 78, ex + 146]) {
    for (const side of [-1, 1]) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.02, walk), yellow);
      t.position.set(cx + 1.1, 0.335, ez + side * walkZ); t.receiveShadow = true; scene.add(t);
    }
  }

  // 6) 路名牌：路口处一块蓝底白字
  for (const [cx, label] of [[ex + 14, '中山七路'], [ex + 78, '光孝路']] as Array<[number, string]>) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const g2 = c.getContext('2d')!;
    g2.fillStyle = '#1f4f9c'; g2.fillRect(0, 0, 256, 64);
    g2.fillStyle = '#ffffff'; g2.font = '600 30px system-ui,sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle';
    g2.fillText(label, 128, 34);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.24), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, side: THREE.DoubleSide }));
    plate.position.set(cx - 2.2, 2.28, ez - (walkZ - 0.2)); scene.add(plate);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.3, 6), steel);
    collision?.addDisc(cx-2.2,ez-walkZ+.2,.04,0,2.3);
    post.position.set(cx - 2.2, 1.15, ez - (walkZ - 0.2)); scene.add(post);
  }
}

function makeLeafSprays(count:number,seed:number){
  // Near trees carry a second, open silhouette of individual leaf sprays.
  // Share one folded leaf geometry across the entire row; no per-frame updates.
  const sprayGeo=new THREE.BufferGeometry();
  const verts:number[]=[], tones:number[]=[];
  const leafRandom=rnd(seed+171);
  for(let k=0;k<164;k++){
    const a=leafRandom()*6.283, radial=Math.sqrt(leafRandom())*.68;
    const x=Math.cos(a)*radial,z=Math.sin(a)*radial;
    const y=.42-radial*.52+leafRandom()*.32;
    const len=.045+.085*leafRandom(), dx=len*Math.cos(a),dz=len*Math.sin(a);
    const droop=(leafRandom()-.7)*len;
    verts.push(x,y,z,x+dx*.45-dz*.27,y+.014,z+dz*.45+dx*.27,x+dx,y+droop,z+dz,
      x,y,z,x+dx,y+droop,z+dz,x+dx*.45+dz*.27,y+.014,z+dz*.45-dx*.27);
    const tint=new THREE.Color(0x34412a).lerp(new THREE.Color(0xa29c5d),leafRandom()**2);
    for(let n=0;n<6;n++)tones.push(tint.r,tint.g,tint.b);
  }
  sprayGeo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  sprayGeo.setAttribute('color',new THREE.Float32BufferAttribute(tones,3));
  sprayGeo.computeVertexNormals();
  const sprays=new THREE.InstancedMesh(sprayGeo,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}),count*17);
  return sprays;
}
