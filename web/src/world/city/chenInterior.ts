import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CollisionWorld } from '../../core/Collision';
import { textBoard } from '../markers';

/**
 * Fit-out of the Chen Clan Academy model (SM_ChenHall.glb, scripts/20_chen_hall.py): steps up to the
 * moon platform (月台) in front of the main hall, and furnishings / exhibits in the halls and side
 * corridors, so the compound is not empty. Everything is built in the model's local frame (glTF metres,
 * +Z = front / south, courtyard floor at y = -2.0) as a child of the landmark, merged per material.
 *
 * Layout read off the model (see .tmp/chen_map2.png): a 3 x 3 grid of halls, columns x in [-35,-15],
 * [-14,14], [15,35]; rows z in [-28,-15.5] (rear), [-8,5] (middle, the main hall 聚贤堂 on a 1.1 m
 * platform with the moon platform z 5..12 in front), [14.5,27] (front, the gate halls). Long side
 * corridors run along x = +-35.3..38.2; 1 m alleys separate the hall columns.
 */

const Y0 = -2.0; // courtyard floor (local)

interface Fit {
  /** remove model triangles where the new stairs cut through the platform edge (world coords, 9 floats each) */
  trim: (tris: Float32Array) => Float32Array;
  /** no wall collision here (the stairs opening) */
  skipWall: (x: number, z: number, y: number) => boolean;
  /** extra walkable surfaces (stair treads), world coords: 9 numbers per triangle */
  floors: Array<[number, number, number, number, number, number, number, number, number]>;
}

type Box = { x: number; y: number; z: number; w: number; h: number; d: number; ry?: number };

/** local platform-top height: highest upward face near (x, z) on the model (local coords) */
function sampleTop(obj: THREE.Object3D, x: number, z: number, below: number): number {
  let best = Y0;
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const pos = m.geometry.attributes.position as THREE.BufferAttribute;
    const idx = m.geometry.index;
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i < n; i += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k);
      const [a, b, c] = v;
      const ny = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
      if (Math.abs(a.y - b.y) > 0.01 || Math.abs(a.y - c.y) > 0.01 || a.y >= below) continue;
      const d = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
      if (Math.abs(d) < 1e-9 || Math.abs(ny) < 1e-9) continue;
      const l1 = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / d;
      const l2 = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / d;
      if (l1 < 0 || l2 < 0 || 1 - l1 - l2 < 0) continue;
      if (a.y > best) best = a.y;
    }
  });
  return best;
}

/**
 * Inner face of the wall behind / in front of a hall: the steep face nearest to zFrom (in direction dir)
 * that spans x and stands at eye height, searched within `range` metres of zGuess (local coords).
 */
function wallFace(obj: THREE.Object3D, x: number, zGuess: number, zFrom: number, range = 1.5): number {
  let best = zGuess, bestD = Infinity;
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const pos = m.geometry.attributes.position as THREE.BufferAttribute;
    const idx = m.geometry.index;
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i < n; i += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k);
      const [a, b, c] = v;
      const zs = [a.z, b.z, c.z], xs = [a.x, b.x, c.x], ys = [a.y, b.y, c.y];
      if (Math.max(...zs) - Math.min(...zs) > 0.05) continue; // faces of constant z only
      if (Math.min(...xs) > x || Math.max(...xs) < x || Math.min(...ys) > Y0 + 1.5 || Math.max(...ys) < Y0 + 1.5) continue;
      const z = zs[0];
      if (Math.abs(z - zGuess) > range) continue;
      const d = Math.abs(z - zFrom);
      if (d < bestD) (bestD = d), (best = z);
    }
  });
  return best;
}

export function furnishChenHall(obj: THREE.Object3D, collision: CollisionWorld): Fit {
  obj.updateMatrixWorld(true);
  const plat = sampleTop(obj, 0, 9, Y0 + 2); // moon platform top
  const hallFloor = sampleTop(obj, 0, -2, Y0 + 2); // main hall floor
  const toWorld = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(obj.matrixWorld);
  const yaw = obj.rotation.y;

  // ------------------------------------------------------------------ geometry buckets per material
  const M = {
    wood: new THREE.MeshStandardMaterial({ color: 0x5a3426, roughness: 0.55 }),
    lacquer: new THREE.MeshStandardMaterial({ color: 0x7a2a22, roughness: 0.45 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xb08a44, roughness: 0.35, metalness: 0.7 }),
    stone: new THREE.MeshStandardMaterial({ color: 0xb4ada2, roughness: 0.85 }),
    bronze: new THREE.MeshStandardMaterial({ color: 0x4c4a3e, roughness: 0.4, metalness: 0.8 }),
    porcelain: new THREE.MeshStandardMaterial({ color: 0xe8ece9, roughness: 0.25 }),
    blue: new THREE.MeshStandardMaterial({ color: 0x2c4f86, roughness: 0.3 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xcfe0e4, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false }),
    lantern: new THREE.MeshStandardMaterial({ color: 0xb8312a, roughness: 0.6, emissive: 0xff7a3a, emissiveIntensity: 0.55 }),
    green: new THREE.MeshStandardMaterial({ color: 0x3e6a3a, roughness: 0.8 }),
    silk: new THREE.MeshStandardMaterial({ color: 0xd9c9a3, roughness: 0.7 }),
  };
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const put = (m: THREE.Material, g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0) => {
    g.rotateY(ry);
    g.translate(x, y, z);
    const ng = g.index ? g.toNonIndexed() : g;
    ng.deleteAttribute('uv');
    (parts.get(m) ?? parts.set(m, []).get(m)!).push(ng);
  };
  const box = (m: THREE.Material, b: Box) => put(m, new THREE.BoxGeometry(b.w, b.h, b.d), b.x, b.y + b.h / 2, b.z, b.ry ?? 0);
  /** solid furniture: blocks the player (world-space box) */
  const block = (b: Box, pad = 0.05) => {
    const c = toWorld(b.x, 0, b.z);
    collision.addBox(c.x, c.z, b.w + pad * 2, b.d + pad * 2, yaw + (b.ry ?? 0));
  };
  const lathe = (m: THREE.Material, profile: Array<[number, number]>, x: number, y: number, z: number, seg = 14) =>
    put(m, new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), seg), x, y, z);
  const boards: THREE.Mesh[] = [];
  const board = (lines: Parameters<typeof textBoard>[0], w: number, h: number, x: number, y: number, z: number, ry: number, bg = '#5a2c22', px: [number, number] = [1024, 256]) => {
    const tex = textBoard(lines, px[0], px[1], bg);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    boards.push(mesh);
  };

  // ------------------------------------------------------------------ steps up to the moon platform (both ends)
  const rise = plat - Y0;
  const nSteps = Math.max(3, Math.ceil(rise / 0.16));
  const sh = rise / nSteps, tread = 0.32;
  const stairZ0 = 7.0, stairZ1 = 10.5; // along the platform's short ends
  const edge = 11.25; // platform end faces at x = +-11.25 (model)
  const floors: Fit['floors'] = [];
  for (const s of [-1, 1]) {
    for (let k = 0; k < nSteps; k++) {
      // step k: top at Y0 + (k+1)*sh, from x = s*(edge + (nSteps-k)*tread) to the platform edge
      const xOut = s * (edge + (nSteps - k) * tread), xIn = s * edge;
      const top = Y0 + (k + 1) * sh;
      const w = Math.abs(xOut - xIn);
      box(M.stone, { x: (xOut + xIn) / 2, y: Y0, z: (stairZ0 + stairZ1) / 2, w, h: top - Y0, d: stairZ1 - stairZ0 });
      // the top tread runs 0.15 m onto the platform so there is no gap at the landing
      const xEnd = k === nSteps - 1 ? xIn - s * 0.15 : xOut + s * -tread;
      const a = toWorld(xOut, top, stairZ0), b = toWorld(xEnd, top, stairZ0);
      const c = toWorld(xEnd, top, stairZ1), d = toWorld(xOut, top, stairZ1);
      floors.push([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z], [a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z]);
    }
    // cheek walls beside the flight
    const xOut = s * (edge + nSteps * tread);
    for (const zc of [stairZ0 - 0.15, stairZ1 + 0.15]) {
      box(M.stone, { x: (xOut + s * edge) / 2, y: Y0, z: zc, w: Math.abs(xOut - s * edge), h: rise + 0.45, d: 0.3 });
      block({ x: (xOut + s * edge) / 2, y: Y0, z: zc, w: Math.abs(xOut - s * edge), h: 1, d: 0.3 });
    }
    // the platform's end face is one quad in the model and goes with the cut: rebuild it either side of the flight
    for (const [za, zb] of [
      [5.12, stairZ0 - 0.3],
      [stairZ1 + 0.3, 12.12],
    ]) {
      box(M.stone, { x: s * (edge + 0.05), y: Y0, z: (za + zb) / 2, w: 0.2, h: rise, d: zb - za });
      block({ x: s * (edge + 0.05), y: Y0, z: (za + zb) / 2, w: 0.2, h: 1, d: zb - za }, 0.02);
    }
  }
  // cut volume: the platform's end faces and balustrade where the flights land (local box, any height above the courtyard)
  const inCut = (lx: number, lz: number) => Math.abs(Math.abs(lx) - edge) < 0.6 && lz > stairZ0 && lz < stairZ1;
  const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
  const lv = new THREE.Vector3();
  const local = (x: number, y: number, z: number) => lv.set(x, y, z).applyMatrix4(inv);
  // hide the same triangles in the visible model
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry;
    const pos = g.attributes.position as THREE.BufferAttribute;
    if (!g.index) return;
    const idx = g.index.array;
    const keep: number[] = [];
    let cut = 0;
    for (let i = 0; i < idx.length; i += 3) {
      const cx = (pos.getX(idx[i]) + pos.getX(idx[i + 1]) + pos.getX(idx[i + 2])) / 3;
      const cy = (pos.getY(idx[i]) + pos.getY(idx[i + 1]) + pos.getY(idx[i + 2])) / 3;
      const cz = (pos.getZ(idx[i]) + pos.getZ(idx[i + 1]) + pos.getZ(idx[i + 2])) / 3;
      if (inCut(cx, cz) && cy > Y0 + 0.02 && cy < plat + 1.4 && !(Math.abs(cy - plat) < 0.02)) cut++;
      else keep.push(idx[i], idx[i + 1], idx[i + 2]);
    }
    if (!cut) return;
    const ng = g.clone(); // the cached GLTF geometry stays intact
    ng.userData = { ...ng.userData, shared: false };
    ng.setIndex(keep);
    m.geometry = ng;
  });

  // ------------------------------------------------------------------ main hall 聚贤堂 (on the platform)
  const H = hallFloor;
  // centre: square table and a pair of armchairs before the existing altar screen
  box(M.wood, { x: 0, y: H, z: -2.6, w: 1.0, h: 0.82, d: 1.0 });
  block({ x: 0, y: H, z: -2.6, w: 1.0, h: 0.8, d: 1.0 });
  for (const s of [-1, 1]) {
    box(M.wood, { x: s * 1.25, y: H, z: -2.7, w: 0.62, h: 0.48, d: 0.56 });
    box(M.wood, { x: s * 1.25, y: H + 0.48, z: -2.98, w: 0.62, h: 0.62, d: 0.06 });
    block({ x: s * 1.25, y: H, z: -2.7, w: 0.62, h: 0.5, d: 0.6 });
  }
  // two rows of chairs with tea tables facing the centre aisle
  for (const s of [-1, 1])
    for (let k = 0; k < 4; k++) {
      const z = -4.6 + k * 2.1;
      box(M.wood, { x: s * 9.6, y: H, z, w: 0.56, h: 0.46, d: 0.56 });
      box(M.wood, { x: s * 9.92, y: H + 0.46, z, w: 0.06, h: 0.6, d: 0.56 });
      block({ x: s * 9.7, y: H, z, w: 0.66, h: 0.5, d: 0.6 });
      if (k < 3) {
        box(M.lacquer, { x: s * 9.7, y: H, z: z + 1.05, w: 0.5, h: 0.62, d: 0.5 });
        block({ x: s * 9.7, y: H, z: z + 1.05, w: 0.5, h: 0.6, d: 0.5 });
      }
    }
  // palace lanterns
  const lanternAt = (x: number, yTop: number, z: number, scale = 1) => {
    lathe(M.lantern, [[0.0, 0], [0.22 * scale, 0.06], [0.3 * scale, 0.3 * scale], [0.22 * scale, 0.56 * scale], [0.0, 0.62 * scale]], x, yTop - 0.9 * scale, z, 10);
    box(M.gold, { x, y: yTop - 0.3 * scale, z, w: 0.04, h: 0.3 * scale, d: 0.04 });
  };
  for (const x of [-4.2, 4.2]) for (const z of [-3.6, 1.8]) lanternAt(x, H + 4.0, z, 1.2);
  board([{ text: '聚贤堂', size: 150, weight: 700, color: '#f1d68a', font: "'KaiTi','STKaiti','SimSun',serif" }], 3.4, 0.95, 0, H + 3.25, 4.35, Math.PI, '#3a1e16');
  // bronze incense burner on the moon platform
  lathe(M.bronze, [[0, 0], [0.42, 0.05], [0.5, 0.35], [0.46, 0.7], [0.56, 0.78], [0.4, 0.84], [0, 0.86]], 0, plat, 9.0);
  for (const s of [-1, 1]) box(M.bronze, { x: s * 0.42, y: plat + 0.78, z: 9.0, w: 0.08, h: 0.3, d: 0.2 });
  block({ x: 0, y: plat, z: 9.0, w: 1.1, h: 1, d: 1.1 });

  // ------------------------------------------------------------------ rear hall: ancestral tablets on the shrine
  const shrineTop = sampleTop(obj, 0, -26, Y0 + 2.2);
  for (let tier = 0; tier < 3; tier++)
    for (let k = -4; k <= 4; k++) {
      const x = k * 0.62, z = -26.6 + tier * 0.5, y = shrineTop + tier * 0.28;
      box(M.lacquer, { x, y, z, w: 0.26, h: 0.62, d: 0.05 });
      box(M.gold, { x, y: y + 0.12, z: z + 0.03, w: 0.12, h: 0.42, d: 0.01 });
    }
  // the model's own offering table (slab top at Y0 + 1.125) carries the burner and candlesticks
  const slab = sampleTop(obj, 0, -22.2, Y0 + 1.6);
  lathe(M.bronze, [[0, 0], [0.18, 0.02], [0.22, 0.16], [0.2, 0.3], [0, 0.32]], 0, slab, -22.2);
  for (const s of [-1, 1]) {
    box(M.lacquer, { x: s * 1.1, y: slab, z: -22.2, w: 0.07, h: 0.4, d: 0.07 });
    lanternAt(s * 3.2, Y0 + 4.2, -21.5);
  }
  board([{ text: '祖堂', size: 150, weight: 700, color: '#f1d68a', font: "'KaiTi','STKaiti','SimSun',serif" }], 2.2, 0.8, 0, Y0 + 3.6, -16.3, Math.PI, '#3a1e16');

  // ------------------------------------------------------------------ gate hall: visitor desk, benches
  box(M.wood, { x: 8.6, y: Y0, z: 20.5, w: 2.6, h: 1.05, d: 0.7 });
  block({ x: 8.6, y: Y0, z: 20.5, w: 2.6, h: 1, d: 0.7 });
  // board on a stand beside the desk (not across it: the guide behind the desk must stay visible)
  box(M.wood, { x: 6.1, y: Y0, z: 20.55, w: 0.07, h: 0.9, d: 0.07 });
  board([{ text: '游客服务', size: 120, weight: 700, color: '#f1e6c8' }, { text: 'Visitor service', size: 60, color: '#d9c9a3' }], 1.1, 0.42, 6.1, Y0 + 1.12, 20.55, 0, '#5a2c22');
  for (const x of [-9, -5]) {
    box(M.wood, { x, y: Y0, z: 23.2, w: 2.0, h: 0.45, d: 0.45 });
    block({ x, y: Y0, z: 23.2, w: 2.0, h: 0.5, d: 0.45 });
  }

  // ------------------------------------------------------------------ side halls: exhibitions of the building's crafts
  // the academy is known for "three carvings, two sculptures, one casting" in its decoration
  const crafts: Array<[string, string, string]> = [
    ['木雕', 'Wood carving', 'wood'],
    ['石雕', 'Stone carving', 'stone'],
    ['砖雕', 'Brick carving', 'brick'],
    ['陶塑', 'Ceramic sculpture', 'ceramic'],
    ['灰塑', 'Plaster sculpture', 'plaster'],
    ['铜铁铸', 'Bronze and iron casting', 'metal'],
  ];
  const halls: Array<[number, number, number]> = [
    // [centre x, back wall inner z, front wall inner z]
    [-25, -27.4, -16.1],
    [25, -27.4, -16.1],
    [-25, -7.6, 4.4],
    [25, -7.6, 4.4],
    [-25, 15.0, 26.4],
    [25, 15.0, 26.4],
  ];
  halls.forEach(([cx, zb0, zf], i) => {
    const [zh, en, kind] = crafts[i];
    const zc = (zb0 + zf) / 2;
    // the actual inner face of the back wall (panels hang on it, not inside it)
    const zb = wallFace(obj, cx, zb0, zc);
    // two display cases along the hall axis, between the column rows
    for (const dx of [-4.6, 4.6]) {
      const x = cx + dx;
      box(M.wood, { x, y: Y0, z: zc, w: 2.4, h: 0.85, d: 1.0 });
      box(M.glass, { x, y: Y0 + 0.85, z: zc, w: 2.3, h: 0.7, d: 0.92 });
      block({ x, y: Y0, z: zc, w: 2.4, h: 1, d: 1.0 });
      exhibit(kind, x, Y0 + 0.85, zc);
    }
    // three framed panels on the back wall
    for (const dx of [-5.5, 0, 5.5]) {
      box(M.wood, { x: cx + dx, y: Y0 + 1.0, z: zb + 0.06, w: 2.0, h: 1.3, d: 0.08 });
      box(kind === 'wood' || kind === 'metal' ? M.wood : kind === 'ceramic' ? M.porcelain : M.silk, { x: cx + dx, y: Y0 + 1.1, z: zb + 0.11, w: 1.8, h: 1.1, d: 0.03 });
    }
    board([{ text: `陈家祠装饰工艺 · ${zh}`, size: 92, weight: 700, color: '#f1e6c8' }, { text: `Chen Clan Academy crafts · ${en}`, size: 52, color: '#d9c9a3' }], 2.6, 0.65, cx, Y0 + 2.75, zb + 0.13, 0, '#4a261d');
  });

  function exhibit(kind: string, x: number, y: number, z: number) {
    if (kind === 'ceramic' || kind === 'plaster') {
      // figures / vases on the case
      for (const dx of [-0.7, 0, 0.7]) {
        lathe(kind === 'ceramic' ? M.blue : M.porcelain, [[0, 0], [0.12, 0.02], [0.16, 0.18], [0.1, 0.34], [0.12, 0.42], [0, 0.44]], x + dx, y, z);
      }
    } else if (kind === 'metal') {
      lathe(M.bronze, [[0, 0], [0.22, 0.03], [0.26, 0.22], [0.24, 0.4], [0, 0.42]], x, y, z);
      for (const dx of [-0.75, 0.75]) box(M.bronze, { x: x + dx, y, z, w: 0.35, h: 0.3, d: 0.25 });
    } else {
      // carved relief panels lying in the case
      for (const dx of [-0.55, 0.55]) {
        box(kind === 'wood' ? M.wood : M.stone, { x: x + dx, y, z, w: 0.9, h: 0.08, d: 0.6 });
        box(kind === 'wood' ? M.gold : M.stone, { x: x + dx, y: y + 0.08, z, w: 0.7, h: 0.04, d: 0.4 });
      }
    }
  }

  // ------------------------------------------------------------------ side corridors: lanterns, benches, potted plants
  for (const s of [-1, 1]) {
    for (let z = -24; z <= 38; z += 6.2) lanternAt(s * 36.8, Y0 + 3.0, z, 0.8);
    for (const z of [-12, 10, 31]) {
      box(M.wood, { x: s * 37.6, y: Y0 + 0.12, z, w: 0.42, h: 0.42, d: 1.8 });
      block({ x: s * 37.6, y: Y0, z, w: 0.42, h: 0.5, d: 1.8 });
    }
  }
  // courtyard planters (blue and white porcelain with a pruned shrub)
  const planter = (x: number, z: number) => {
    lathe(M.porcelain, [[0, 0], [0.42, 0.02], [0.55, 0.45], [0.5, 0.7], [0.58, 0.74], [0, 0.74]], x, Y0, z);
    box(M.blue, { x, y: Y0 + 0.3, z, w: 1.12, h: 0.12, d: 1.12 });
    put(M.green, new THREE.IcosahedronGeometry(0.62, 1), x, Y0 + 1.3, z);
    block({ x, y: Y0, z, w: 1.1, h: 1, d: 1.1 });
  };
  for (const s of [-1, 1]) {
    planter(s * 22, 9.8);
    planter(s * 22, -11.8);
    planter(s * 6, 30.5);
  }

  // ------------------------------------------------------------------ one mesh per material, parented to the model
  const fit = new THREE.Group();
  fit.name = 'chen_fitout';
  for (const [m, geos] of parts) {
    const g = mergeGeometries(geos, false);
    if (!g) continue;
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = m !== M.glass && m !== M.lantern;
    mesh.receiveShadow = true;
    fit.add(mesh);
  }
  for (const b of boards) fit.add(b);
  obj.add(fit);
  obj.updateMatrixWorld(true);

  return {
    trim(tris: Float32Array) {
      const out: number[] = [];
      for (let i = 0; i < tris.length; i += 9) {
        const p = local((tris[i] + tris[i + 3] + tris[i + 6]) / 3, (tris[i + 1] + tris[i + 4] + tris[i + 7]) / 3, (tris[i + 2] + tris[i + 5] + tris[i + 8]) / 3);
        if (inCut(p.x, p.z) && p.y > Y0 + 0.02 && p.y < plat + 1.4 && !(Math.abs(p.y - plat) < 0.02)) continue;
        for (let k = 0; k < 9; k++) out.push(tris[i + k]);
      }
      return new Float32Array(out);
    },
    skipWall(x: number, z: number, y: number) {
      const p = local(x, y, z);
      return inCut(p.x, p.z);
    },
    floors,
  };
}
