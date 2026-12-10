import * as THREE from 'three';
import type { Assets } from '../core/Assets';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type CompoundWall = { ax:number; az:number; bx:number; bz:number };
export type CompoundFloor = { x0:number; x1:number; z0:number; z1:number; h:number };
export type Compound = { group: THREE.Group; walls: CompoundWall[]; floors: CompoundFloor[] };

const FILES = {
  hall: '/assets/export/landmarks/CJC_Hall_Interior_Module.glb',
  side: '/assets/export/landmarks/CJC_SideHall_Interior_Module.glb',
  gate: '/assets/export/landmarks/CJC_WallGate_Interior_Module.glb',
  ground: '/assets/export/landmarks/CJC_Ground_Module.glb',
  corr: '/assets/export/landmarks/CJC_Corridor_Module.glb',
};

function compact(src: THREE.Object3D): THREE.Group {
  src.updateMatrixWorld(true);
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  src.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    if (!mat) return;
    let g = m.geometry.clone();
    if (g.index) g = g.toNonIndexed();
    g.applyMatrix4(m.matrixWorld);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((g.attributes.position?.count ?? 0) * 2), 2));
    for (const k of Object.keys(g.attributes)) if (!['position','normal','uv'].includes(k)) g.deleteAttribute(k);
    const arr = byMat.get(mat) ?? []; arr.push(g); byMat.set(mat, arr);
  });
  const out = new THREE.Group();
  for (const [mat, list] of byMat) {
    const merged = mergeGeometries(list, false);
    if (merged) out.add(new THREE.Mesh(merged, mat));
    else for (const g of list) out.add(new THREE.Mesh(g, mat));
  }
  return out;
}

export async function buildCJCCompound(assets: Assets, opts: { rawGate?: boolean } = {}): Promise<Compound & { gateObject?: THREE.Object3D }> {
  const [hallG, sideG, gateG, groundG, corrG] = await Promise.all([
    assets.gltf(FILES.hall), assets.gltf(FILES.side), assets.gltf(FILES.gate), assets.gltf(FILES.ground), assets.gltf(FILES.corr),
  ]);
  const hall = compact(hallG.scene), side = compact(sideG.scene), gate = compact(gateG.scene), ground = compact(groundG.scene), corr = compact(corrG.scene);
  const group = new THREE.Group();
  const walls: CompoundWall[] = [];
  const floors: CompoundFloor[] = [];
  const put = (src: THREE.Object3D, x: number, z: number, rot = 0, scale = 1) => {
    const o = src.clone(true); o.position.set(x, 0, z); o.rotation.y = rot; o.scale.setScalar(scale);
    o.traverse((q) => { const m = q as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    group.add(o); return o;
  };
  const wall = (ax:number,az:number,bx:number,bz:number) => walls.push({ax,az,bx,bz});
  const hallWalls = (cx:number, zFront:number, zBack:number, half=12, door=1.7) => {
    wall(cx-half,zFront,cx-door,zFront); wall(cx+door,zFront,cx+half,zFront);
    wall(cx-half,zBack,cx-door,zBack); wall(cx+door,zBack,cx+half,zBack);
    wall(cx-half,zFront,cx-half,zBack); wall(cx+half,zFront,cx+half,zBack);
  };
  // gate + wings（rawGate 时保留原始层级，门扇才能单独旋转）
  const gateObject = opts.rawGate ? (() => { const o = gateG.scene.clone(true); o.position.set(0, 0, 0); group.add(o); return o; })() : put(gate,0,0,0,1); wall(-9,0,-1.4,0); wall(1.4,0,9,0);
  for (const sx of [-1,1]) { put(side,sx*12,-1,0,.6); wall(sx*9,0,sx*15,0); }
  // three central halls
  for (const [z0,z1] of [[-14,-6],[-41,-29],[-70,-56]]) {
    put(hall,0,(z0+z1)/2,0,1); hallWalls(0,z1,z0);
    floors.push({x0:-11.8,x1:11.8,z0:z0+.2,z1:z1-.2,h:.5});
  }
  // two courtyards
  put(ground,0,-22,0,1); put(ground,0,-48,0,1);
  // side halls, doors facing inward
  for (const sx of [-1,1]) for (const z of [-20,-49]) {
    put(side,sx*20,z,sx>0?-Math.PI/2:Math.PI/2,1);
    floors.push({x0:sx>0?15: -25, x1:sx>0?25:-15, z0:z-5, z1:z+3, h:.48});
  }
  // corridors
  for (const sx of [-1,1]) for (const z of [-14,-35,-58]) put(corr,sx*15,z,Math.PI/2,1);
  // perimeter walls: use simple brick groups (visual only); collision omitted here
  const brick = new THREE.MeshStandardMaterial({ color: 0x6f6e64, roughness: .95 });
  const wallBox = (w:number,d:number,x:number,z:number) => { const m=new THREE.Mesh(new THREE.BoxGeometry(w,3.2,d),brick); m.position.set(x,1.6,z); m.castShadow=m.receiveShadow=true; group.add(m); };
  for (const sx of [-1,1]) wallBox(.7,72,sx*28,-32);
  wallBox(56,.7,0,-70);
  return { group, walls, floors, gateObject };
}
