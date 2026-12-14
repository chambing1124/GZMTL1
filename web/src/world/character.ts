import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Low-poly game characters shared by the player body and every NPC: one skinned mesh per person
 * (one draw call), a 20-bone skeleton with blended joints, vertex colours for clothing, and procedural
 * animation (idle, walk, talk, phone, wait, ride). Clean semi-realistic proportions (about 7.5 heads),
 * modelled hands with a palm, finger block and thumb so the player recognises their own hands.
 * Shared geometry and one draw call per outfit.
 *
 * Built facing -Z (three.js yaw 0 looks along -Z), feet at y = 0; +X is the character's right.
 */

export type Role = 'player' | 'staff' | 'clerk' | 'waiter' | 'chef' | 'owner' | 'guide' | 'tourist' | 'passenger';

export interface Outfit {
  role: Role;
  skin: number;
  hair: number;
  hairStyle: 'short' | 'long' | 'bun' | 'bald';
  top: number;
  sleeves: 'long' | 'short';
  bottom: number;
  /** shorts / skirt end at the knee */
  bottomLen: 'long' | 'knee';
  shoes: number;
  apron?: number;
  cap?: number;
  backpack?: number;
  /** collar / trim colour (staff shirt, piping) */
  trim?: number;
  /** thin metal glasses */
  glasses?: boolean;
  /** body scale (height) and build (width) */
  height: number;
  build: number;
  /** drop head, neck and hair (first-person player body) */
  headless?: boolean;
}

const SKINS = [0xd9b08c, 0xc8976f, 0xe3bf9d, 0xb98463, 0xd1a07c];
const HAIRS = [0x1c1714, 0x2a201a, 0x3b2a20, 0x14110f, 0x5a4636];

function rng(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

/** Outfits by role; `seed` varies colours and builds within a role so crowds are not clones. */
export function outfitFor(role: Role, seed = 1): Outfit {
  const r = rng(seed + role.length * 7919);
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length) % a.length];
  const base: Outfit = {
    role,
    skin: pick(SKINS),
    hair: pick(HAIRS),
    hairStyle: r() < 0.45 ? 'long' : r() < 0.15 ? 'bun' : 'short',
    top: 0x6b7480,
    sleeves: 'long',
    bottom: 0x2c3038,
    bottomLen: 'long',
    shoes: 0x1e1f22,
    height: 0.96 + r() * 0.08,
    build: 0.94 + r() * 0.12,
  };
  switch (role) {
    case 'player':
      return { ...base, top: 0x3d5a73, bottom: 0x2a3446, shoes: 0xe9e7e1, sleeves: 'long', height: 1, build: 1, headless: true };
    case 'staff':
      // Line 1 station staff: dark blue-grey jacket over a white shirt, cap, dark trousers
      return { ...base, top: 0x283447, trim: 0xe9ecef, bottom: 0x1f242c, cap: 0x283447, hairStyle: 'short', sleeves: 'long', glasses: r() < 0.45 };
    case 'guide':
      return { ...base, top: 0x7a2f2a, trim: 0xd9c08a, bottom: 0x2a2523, hairStyle: r() < 0.5 ? 'bun' : 'short' };
    case 'clerk':
    case 'owner':
      return { ...base, top: pick([0xe8e2d4, 0x8a9a8c, 0xc9b79c]), bottom: 0x3a3d42, apron: pick([0x6e4a3a, 0x2f4f46, 0x8c3b2e]), sleeves: 'short' };
    case 'waiter':
      return { ...base, top: 0xeeebe4, bottom: 0x242526, apron: 0x242526, sleeves: 'short', hairStyle: 'short' };
    case 'chef':
      return { ...base, top: 0xf2f0ea, bottom: 0x2b2c2e, apron: 0xf2f0ea, cap: 0xf6f5f0, sleeves: 'long' };
    case 'tourist':
      return {
        ...base,
        top: pick([0xe5523d, 0x3a86c8, 0xf1c84b, 0x4fa36f, 0xf3f1ea, 0x8a5fb0]),
        sleeves: 'short',
        bottom: pick([0x2f3d5c, 0xb9a98a, 0x3a3a3a]),
        bottomLen: r() < 0.5 ? 'knee' : 'long',
        shoes: pick([0xf2f2f0, 0x3a3a3a, 0x7a5236]),
        cap: r() < 0.4 ? pick([0xf3f1ea, 0x24364f, 0xd4473a]) : undefined,
        backpack: r() < 0.6 ? pick([0x2c3a2a, 0x3a2c2c, 0x1f2b3d, 0x8a6a3a]) : undefined,
      };
    default:
      // passengers: everyday city clothes
      return {
        ...base,
        top: pick([0x2f3338, 0xd8d4cc, 0x3f6fa8, 0x7a4f3e, 0x5d7a52, 0xb2463c, 0x8c8f94, 0x1f2b3d, 0xe0b347]),
        sleeves: r() < 0.6 ? 'short' : 'long',
        bottom: pick([0x2a3446, 0x24262a, 0x6a6458, 0x2f3d5c, 0x8b7d6b]),
        bottomLen: r() < 0.2 ? 'knee' : 'long',
        shoes: pick([0x1e1f22, 0xe9e7e1, 0x5a4030]),
        backpack: r() < 0.25 ? pick([0x2c2c2c, 0x3a4a5a]) : undefined,
      };
  }
}

// ------------------------------------------------------------------ skeleton (rest pose, metres)
const J = {
  hips: [0, 0.95, 0],
  spine: [0, 1.06, 0],
  chest: [0, 1.22, 0],
  neck: [0, 1.47, 0],
  head: [0, 1.53, 0],
  shoulderL: [-0.07, 1.41, 0],
  upperArmL: [-0.19, 1.41, 0],
  foreArmL: [-0.215, 1.12, 0],
  handL: [-0.225, 0.87, 0],
  shoulderR: [0.07, 1.41, 0],
  upperArmR: [0.19, 1.41, 0],
  foreArmR: [0.215, 1.12, 0],
  handR: [0.225, 0.87, 0],
  thighL: [-0.095, 0.92, 0],
  shinL: [-0.095, 0.5, 0],
  footL: [-0.095, 0.08, 0],
  thighR: [0.095, 0.92, 0],
  shinR: [0.095, 0.5, 0],
  footR: [0.095, 0.08, 0],
} as const;
type JointName = keyof typeof J | 'root';
const PARENT: Record<Exclude<JointName, 'root'>, JointName> = {
  hips: 'root',
  spine: 'hips',
  chest: 'spine',
  neck: 'chest',
  head: 'neck',
  shoulderL: 'chest',
  upperArmL: 'shoulderL',
  foreArmL: 'upperArmL',
  handL: 'foreArmL',
  shoulderR: 'chest',
  upperArmR: 'shoulderR',
  foreArmR: 'upperArmR',
  handR: 'foreArmR',
  thighL: 'hips',
  shinL: 'thighL',
  footL: 'shinL',
  thighR: 'hips',
  shinR: 'thighR',
  footR: 'shinR',
};
const ORDER: JointName[] = ['root', ...(Object.keys(PARENT) as JointName[])];
const IDX = new Map(ORDER.map((n, i) => [n, i]));

// ------------------------------------------------------------------ geometry
type Part = { g: THREE.BufferGeometry; color: number; bone: JointName; joint?: JointName };

/** tapered elliptical tube from y0 (radii r0x, r0z) to y1 (radii r1x, r1z) around (x, z), capped */
function tube(x: number, z: number, y0: number, y1: number, r0x: number, r0z: number, r1x: number, r1z: number, seg = 10) {
  const g = new THREE.CylinderGeometry(1, 1, 1, seg, 1, false);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5; // 0 bottom .. 1 top
    const rx = r0x + (r1x - r0x) * t, rz = r0z + (r1z - r0z) * t;
    p.setXYZ(i, x + p.getX(i) * rx, y0 + (y1 - y0) * t, z + p.getZ(i) * rz);
  }
  g.computeVertexNormals();
  return g;
}
/** limb segment between two joints (works for slanted limbs) */
function limb(a: readonly number[], b: readonly number[], ra: number, rb: number, seg = 8) {
  const g = new THREE.CylinderGeometry(rb, ra, 1, seg, 1, false);
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  g.scale(1, len, 1);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  g.applyQuaternion(q);
  g.translate(A.x, A.y, A.z);
  return g;
}
function ball(c: readonly number[], r: number, sx = 1, sy = 1, sz = 1, detail = 1) {
  const segments = [6, 8, 16][Math.min(detail, 2)];
  const g = new THREE.SphereGeometry(r, segments, detail === 2 ? 10 : detail === 1 ? 5 : 4);
  g.scale(sx, sy, sz);
  g.translate(c[0], c[1], c[2]);
  return g;
}
function boxAt(x: number, y: number, z: number, w: number, h: number, d: number, rx = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  g.translate(x, y, z);
  return g;
}

function buildParts(o: Outfit): Part[] {
  const P: Part[] = [];
  const add = (g: THREE.BufferGeometry, color: number, bone: JointName, joint?: JointName) => P.push({ g, color, bone, joint });
  const forearmColor = o.sleeves === 'long' ? o.top : o.skin;
  const w = o.build;
  // legs
  for (const [s, th, sh, ft] of [
    [-1, 'thighL', 'shinL', 'footL'],
    [1, 'thighR', 'shinR', 'footR'],
  ] as const) {
    const hip = J[th], knee = J[sh], ankle = J[ft];
    add(limb(hip, knee, 0.082 * w, 0.06 * w, 10), o.bottom, th);
    add(ball(knee, 0.061 * w, 1, 0.92, 1, 1), o.bottomLen === 'knee' ? o.skin : o.bottom, sh, th);
    add(limb(knee, ankle, 0.058 * w, 0.042, 9), o.bottomLen === 'knee' ? o.skin : o.bottom, sh);
    if (o.bottomLen === 'knee') add(limb(knee, [knee[0], knee[1] + 0.06, knee[2]], 0.068 * w, 0.064 * w, 10), o.bottom, th);
    // shoe: heel to toe, slightly rounded toe
    add(ball([ankle[0], 0.044, -0.073], 0.05, 0.99, 0.82, 2.45), o.shoes, ft);
    add(ball([ankle[0], 0.013, -0.073], 0.05, 1.02, 0.24, 2.49), 0x282727, ft);
    add(ball([ankle[0], 0.065, -0.012], 0.047, 0.94, 0.74, 0.92), o.shoes, ft);
    void s;
  }
  // pelvis and torso
  add(tube(0, 0, 0.84, 1.0, 0.165 * w, 0.115 * w, 0.158 * w, 0.11 * w, 12), o.bottom, 'hips');
  add(tube(0, 0.0, 1.0, 1.16, 0.155 * w, 0.108 * w, 0.165 * w, 0.112 * w, 12), o.top, 'spine');
  add(tube(0, 0.0, 1.16, 1.42, 0.168 * w, 0.115 * w, 0.2 * w, 0.118 * w, 12), o.top, 'chest');
  add(ball([0, 1.42, 0], 0.2 * w, 1, 0.32, 0.6, 1), o.top, 'chest'); // shoulder line, closes the torso top
  for (const s of [-1, 1]) add(ball([s * 0.185 * w, 1.405, 0], 0.062 * w, 1, 1, 1, 1), o.top, s < 0 ? 'upperArmL' : 'upperArmR');
  if (o.trim !== undefined) {
    // shirt collar / V at the neck (staff, guide)
    add(boxAt(0, 1.38, -0.112 * w, 0.09, 0.09, 0.012), o.trim, 'chest');
    if (o.role === 'staff') add(boxAt(-0.1, 1.31, -0.118 * w, 0.06, 0.035, 0.01), 0xd6be56, 'chest'); // badge
  }
  if (o.apron !== undefined) {
    add(boxAt(0, 0.88, -0.118 * w, 0.3 * w, 0.42, 0.014), o.apron, 'hips');
    add(boxAt(0, 1.17, -0.118 * w, 0.24 * w, 0.2, 0.014), o.apron, 'chest');
  }
  if (o.backpack !== undefined) {
    add(boxAt(0, 1.2, 0.17 * w, 0.28 * w, 0.36, 0.14), o.backpack, 'chest');
    for (const s of [-1, 1]) add(boxAt(s * 0.1 * w, 1.3, -0.11 * w, 0.035, 0.24, 0.012), o.backpack, 'chest');
  }
  // arms and hands
  for (const [s, ua, fa, hd] of [
    [-1, 'upperArmL', 'foreArmL', 'handL'],
    [1, 'upperArmR', 'foreArmR', 'handR'],
  ] as const) {
    const sh = J[ua], el = J[fa], wr = J[hd];
    add(limb(sh, el, 0.052 * w, 0.044 * w, 8), o.top, ua);
    add(ball(el, 0.044 * w, 1, 0.93, 1, 1), forearmColor, fa, ua);
    add(limb(el, wr, 0.042 * w, 0.033, 8), forearmColor, fa);
    if (o.sleeves === 'short') add(limb(sh, [sh[0] + (el[0] - sh[0]) * 0.45, sh[1] + (el[1] - sh[1]) * 0.45, 0], 0.06 * w, 0.056 * w, 8), o.top, ua);
    // hand: palm, finger block curled a little forward, thumb on the front side
    const hx = wr[0] + s * 0.004, hy = wr[1];
    add(ball([hx, hy - 0.046, 0], 0.042, 0.44, 1.14, 0.83), o.skin, hd);
    for (let finger = 0; finger < 4; finger++) {
      const z = -0.022 + finger * 0.015;
      const length = [0.047, 0.058, 0.053, 0.040][finger];
      add(limb([hx, hy - 0.077, z], [hx - s * 0.009, hy - 0.077 - length, z], 0.009, 0.006, 6), o.skin, hd);
    }
    add(limb([hx, hy - 0.035, -0.023], [hx - s * 0.022, hy - 0.078, -0.038], 0.011, 0.007, 6), o.skin, hd);
  }
  if (!o.headless) {
    add(tube(0, 0, 1.44, 1.53, 0.05, 0.05, 0.047, 0.047, 8), o.skin, 'neck');
    const hc = [0, 1.635, -0.005];
    add(ball(hc, 0.1, 1.0, 1.18, 1.08, 2), o.skin, 'head');
    // jaw / chin and nose
    add(ball([0, 1.565, -0.045], 0.06, 1.15, 0.8, 1, 1), o.skin, 'head');
    add(ball([0, 1.626, -0.11], 0.018, 0.61, 1.26, 0.98), o.skin, 'head');
    // ears
    for (const s of [-1, 1]) add(ball([s * 0.1, 1.635, 0.005], 0.022, 0.5, 1, 0.8, 0), o.skin, 'head');
    // eyes: sclera, iris, pupil, upper lid line, angled brows
    for (const s of [-1, 1]) {
      add(ball([s * 0.036, 1.652, -0.099], 0.011, 1.14, 0.44, 0.44, 1), 0xd1c5b7, 'head');
      add(ball([s * 0.036, 1.652, -0.108], 0.009, 1, 1, 0.55, 1), 0x3a2418, 'head');
      add(ball([s * 0.036, 1.652, -0.114], 0.0045, 1, 1, 0.5, 0), 0x090807, 'head');
      add(boxAt(s * 0.036, 1.662, -0.108, 0.03, 0.004, 0.006), 0x2a1a12, 'head');
      const brow = new THREE.BoxGeometry(0.042, 0.009, 0.012); brow.rotateZ(s * -0.13); brow.translate(s * 0.04, 1.68, -0.102); add(brow, o.hair, 'head');
    }
    // nose bridge / nostrils
    add(ball([0, 1.612, -0.112], 0.016, 0.8, 0.9, 1, 1), o.skin, 'head');
    for (const s of [-1, 1]) add(ball([s * 0.012, 1.596, -0.113], 0.004, 1, 1, 1, 0), 0x6f4436, 'head');
    // lips: upper/lower + centre line
    add(boxAt(0, 1.585, -0.103, 0.042, 0.008, 0.008), 0x8c5146, 'head');
    add(boxAt(0, 1.575, -0.102, 0.036, 0.007, 0.008), 0xa86558, 'head');
    add(ball([0, 1.583, -0.104], 0.021, 1, 0.088, 0.09), 0x704a43, 'head');
    // cheek/jaw planes for a less spherical face
    for (const s of [-1, 1]) add(ball([s * 0.07, 1.605, -0.05], 0.026, 0.9, 0.9, 0.7, 0), o.skin, 'head');
    if (o.glasses) {
      for (const s of [-1, 1]) {
        const rim = new THREE.TorusGeometry(0.024, 0.003, 6, 12); rim.translate(s * 0.036, 1.652, -0.12); add(rim, 0x2b2b28, 'head');
      }
      add(boxAt(0, 1.652, -0.12, 0.024, 0.003, 0.003), 0x2b2b28, 'head');
      for (const s of [-1, 1]) add(boxAt(s * 0.058, 1.652, -0.063, 0.004, 0.004, 0.115), 0x2b2b28, 'head');
    }
    // hair
    if (o.hairStyle !== 'bald') {
      add(ball([0, 1.675, 0.012], 0.106, 1.04, 0.95, 1.08, 1), o.hair, 'head');
      if (o.hairStyle === 'long') add(ball([0, 1.585, 0.060], 0.102, 1, 1.15, 0.53, 2), o.hair, 'head');
      if (o.hairStyle === 'bun') add(ball([0, 1.7, 0.1], 0.045, 1, 1, 1, 1), o.hair, 'head');
    }
    if (o.cap !== undefined) {
      if (o.role === 'chef') add(tube(0, 0.01, 1.71, 1.86, 0.1, 0.1, 0.11, 0.11, 12), o.cap, 'head');
      else {
        add(tube(0, 0.01, 1.68, 1.74, 0.108, 0.115, 0.1, 0.105, 12), o.cap, 'head');
        add(boxAt(0, 1.69, -0.12, 0.17, 0.012, 0.09), o.role === 'staff' ? 0x15181d : o.cap, 'head');
        if (o.role === 'staff') add(boxAt(0, 1.715, -0.118, 0.04, 0.03, 0.008), 0xd6be56, 'head');
      }
    }
  }
  return P;
}

/** geometries per outfit, reference-counted: freed when the last character wearing it is disposed */
const geoCache = new Map<string, { g: THREE.BufferGeometry; refs: number }>();
const outfitKey = (o: Outfit) => JSON.stringify({ ...o, height: 0, build: Math.round(o.build * 25) / 25 });

function releaseGeometry(key: string) {
  const e = geoCache.get(key);
  if (!e || --e.refs > 0) return;
  e.g.dispose();
  geoCache.delete(key);
}

/** One skinned mesh per outfit, preserving smooth normals and blending the visible joints. */
function characterGeometry(o: Outfit): THREE.BufferGeometry {
  const key = outfitKey(o);
  const hit = geoCache.get(key);
  if (hit) {
    hit.refs++;
    return hit.g;
  }
  const geos: THREE.BufferGeometry[] = [];
  for (const p of buildParts(o)) {
    const g = (p.g.index ? p.g.toNonIndexed() : p.g) as THREE.BufferGeometry;
    g.deleteAttribute('uv');
    const n = g.attributes.position.count;
    const c = new THREE.Color(p.color);
    const col = new Float32Array(n * 3);
    const si = new Uint16Array(n * 4);
    const sw = new Float32Array(n * 4);
    const bi = IDX.get(p.bone)!;
    const parent = p.joint ? IDX.get(p.joint)! : bi;
    const pos = g.attributes.position;
    const centerY = p.joint && p.bone !== 'root' ? J[p.bone][1] : 0;
    for (let i = 0; i < n; i++) {
      const value = 0.95 + 0.035 * Math.sin(pos.getY(i) * 34 + pos.getZ(i) * 12);
      col.set([c.r * value, c.g * value, c.b * value], i * 3);
      const parentWeight = p.joint ? THREE.MathUtils.smoothstep(pos.getY(i) - centerY, -0.046, 0.046) : 0;
      si[i * 4] = bi;
      si[i * 4 + 1] = parent;
      sw[i * 4] = 1 - parentWeight;
      sw[i * 4 + 1] = parentWeight;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    geos.push(g);
  }
  const g = mergeGeometries(geos, false)!;
  g.computeBoundingSphere();
  g.userData.shared = true; // owned by the cache: disposeObject leaves it, Character.dispose releases it
  geoCache.set(key, { g, refs: 1 });
  return g;
}

let sharedMaterial: THREE.MeshStandardMaterial | null = null;
function characterMaterial() {
  if (!sharedMaterial) {
    sharedMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 });
    sharedMaterial.userData.shared = true;
  }
  return sharedMaterial;
}

export type Activity = 'idle' | 'walk' | 'talk' | 'phone' | 'wait' | 'ride' | 'hold' | 'sit';

/**
 * A person: skinned mesh + skeleton + procedural animator. Set `activity`, `speed` (m/s, for walk)
 * and call update(dt). `stride` lets the player body sync its steps to the camera bob.
 */
export class Character extends THREE.Group {
  readonly mesh: THREE.SkinnedMesh;
  readonly bones = new Map<JointName, THREE.Bone>();
  activity: Activity = 'idle';
  speed = 0;
  /** walk phase source: metres walked (null = integrate from speed) */
  stride: number | null = null;
  /** first-person arm pose: hands held a little forward so they show when looking down */
  fpArms = false;
  private phase = 0;
  private t = 0;
  private walkAmt = 0;
  private readonly seed: number;
  private readonly restY: number;
  private posed = false;
  private released = false;

  constructor(
    readonly outfit: Outfit,
    seed = 1,
  ) {
    super();
    this.seed = seed;
    const bones: THREE.Bone[] = [];
    for (const n of ORDER) {
      const b = new THREE.Bone();
      b.name = n;
      bones.push(b);
      this.bones.set(n, b);
    }
    // bones positioned relative to their parents (rest pose = bind pose, no rotation)
    for (const n of ORDER) {
      if (n === 'root') continue;
      const p = PARENT[n as Exclude<JointName, 'root'>];
      const b = this.bones.get(n)!, pb = this.bones.get(p)!;
      const wp = J[n as keyof typeof J];
      const pp = p === 'root' ? [0, 0, 0] : J[p as keyof typeof J];
      b.position.set(wp[0] - pp[0], wp[1] - pp[1], wp[2] - pp[2]);
      pb.add(b);
    }
    const geo = characterGeometry(outfit);
    this.mesh = new THREE.SkinnedMesh(geo, characterMaterial());
    this.mesh.add(this.bones.get('root')!);
    this.mesh.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(bones));
    // the first-person body has no head and holds its arms forward: its shadow would look wrong
    this.mesh.castShadow = !outfit.headless;
    this.mesh.receiveShadow = true;
    // 骨骼姿态会让静态包围球偏小：把半径放大后仍可启用剔除（原来直接关闭，全场角色每帧都提交）
    const bounds = geo.boundingSphere!.clone();
    bounds.radius *= 1.42;
    this.mesh.boundingSphere = bounds;
    this.mesh.frustumCulled = true;
    this.mesh.scale.setScalar(outfit.height);
    this.add(this.mesh);
    this.restY = this.bones.get('hips')!.position.y;
    this.phase = (seed % 97) * 0.37;
    this.t = (seed % 53) * 0.9;
  }

  private rot(n: JointName, x: number, y = 0, z = 0) {
    this.bones.get(n)!.rotation.set(x, y, z);
  }

  update(dt: number) {
    this.posed = true;
    this.t += dt;
    const t = this.t;
    const walking = this.activity === 'walk';
    this.walkAmt += ((walking ? Math.min(1, this.speed / 1.4) : 0) - this.walkAmt) * Math.min(1, dt * 6);
    const a = this.walkAmt;
    if (this.stride !== null) this.phase = (this.stride / 0.8) * Math.PI;
    else this.phase += dt * (this.speed / 0.8) * Math.PI;
    const p = this.phase;
    const s = Math.sin(p), c = Math.cos(p);
    const breathe = Math.sin(t * 1.25 + this.seed) * 0.018;
    const sway = Math.sin(t * 0.45 + this.seed * 0.7) * 0.025 * (1 - a);
    // legs: swing, knee flex on the back swing, foot kept level
    const sitting = this.activity === 'sit';
    const kneeL = Math.max(0, -Math.sin(p - 0.9)) * 0.85 * a + (sitting ? 1.5 : 0);
    const kneeR = Math.max(0, Math.sin(p - 0.9)) * 0.85 * a + (sitting ? 1.5 : 0);
    const sitHip = sitting ? 1.37 : 0;
    this.rot('thighL', s * 0.42 * a + sitHip, 0, -0.02 - sway * 0.4);
    this.rot('thighR', -s * 0.42 * a + sitHip, 0, 0.02 - sway * 0.4);
    this.rot('shinL', -kneeL);
    this.rot('shinR', -kneeR);
    // seated: thigh + shin cancel out, so the foot stays flat
    this.rot('footL', sitting ? 0.05 : kneeL * 0.4 - s * 0.15 * a);
    this.rot('footR', sitting ? 0.05 : kneeR * 0.4 + s * 0.15 * a);
    const hips = this.bones.get('hips')!;
    // seated hips on a 0.45-0.48 m bench (pelvis bottom at the seat)
    hips.position.y = this.restY - 0.018 * a + Math.abs(c) * 0.028 * a - (sitting ? 0.39 : 0);
    hips.rotation.set(0, s * 0.08 * a, sway);
    this.rot('spine', 0.03 * a + breathe * 0.4, -s * 0.06 * a, -sway * 0.6);
    this.rot('chest', breathe, -s * 0.05 * a, -sway * 0.3);
    // head: a slow look around when idle, steady while walking
    const look = this.activity === 'phone' ? 0 : Math.sin(t * 0.21 + this.seed * 1.3) * 0.35 * (1 - a);
    const nod = this.activity === 'talk' ? Math.sin(t * 2.1) * 0.05 : 0;
    const tilt = Math.sin(t * 0.37 + this.seed * 2.1) * 0.045 * (1 - a);
    const glance = Math.sin(t * 0.13 + this.seed) > 0.94 ? 0.12 : 0;
    this.rot('neck', (this.activity === 'phone' ? -0.32 : -0.02) + nod * 0.5, look * 0.4 + glance * 0.4, tilt * 0.4);
    this.rot('head', (this.activity === 'phone' ? -0.28 : 0) + nod, look * 0.6 + glance, tilt);
    // arms
    const swing = s * 0.38 * a;
    let uaL = -swing, uaR = swing, faL = 0.18 + 0.2 * a, faR = 0.18 + 0.2 * a;
    let uaLz = -0.07, uaRz = 0.07;
    if (this.fpArms) {
      // first person: forearms forward at belly height (hands at the lower corners of the view)
      uaL = 0.32 - swing * 0.5;
      uaR = 0.32 + swing * 0.5;
      faL = faR = 0.75;
      uaLz = -0.12;
      uaRz = 0.12;
    }
    switch (this.activity) {
      case 'talk':
        uaR = 0.35 + Math.sin(t * 1.6) * 0.15;
        faR = 1.1 + Math.sin(t * 2.3 + 1) * 0.3;
        uaL = 0.1 + Math.sin(t * 1.2) * 0.08;
        faL = 0.5;
        break;
      case 'phone':
        uaR = 0.45;
        faR = 1.85;
        uaRz = 0.25;
        uaL = 0.2;
        faL = 1.2;
        uaLz = -0.25;
        break;
      case 'wait':
        uaL = uaR = 0.05;
        faL = faR = 0.35;
        uaLz = -0.14;
        uaRz = 0.14;
        break;
      case 'ride':
        // escalator: right hand resting on the moving handrail at hip height
        uaR = 0.25;
        faR = 0.9;
        uaRz = 0.3;
        break;
      case 'hold':
        // standing in a train: right hand up on the overhead grab rail
        uaR = 2.75;
        faR = 0.35;
        uaRz = 0.12;
        uaL = 0.15;
        faL = 0.45;
        break;
      case 'sit':
        uaL = 0.30 + breathe * 0.3;
        uaR = 0.37 + sway;
        faL = 0.94;
        faR = 1.03;
        break;
    }
    this.rot('upperArmL', uaL, 0, uaLz);
    this.rot('upperArmR', uaR, 0, uaRz);
    this.rot('foreArmL', faL, 0, 0);
    this.rot('foreArmR', faR, 0, 0);
    // idle fidget: fingers/forearms drift, feet tap while waiting
    const fidget = Math.sin(t * 1.35 + this.seed * 3.1) * 0.025 * (1 - a);
    this.rot('handL', 0.1 + fidget, 0, 0);
    this.rot('handR', this.activity === 'phone' ? -0.6 : 0.1 - fidget, 0, 0);
    if (this.activity === 'wait') this.rot('footR', Math.max(0, Math.sin(t * 5.2 + this.seed)) * 0.08, 0, 0);
  }

  /** apply the current activity's pose once (for figures too far away to animate every frame) */
  ensurePosed() {
    if (!this.posed) this.update(0);
  }

  override dispose() {
    this.mesh.skeleton.dispose();
    if (!this.released) {
      this.released = true;
      releaseGeometry(outfitKey(this.outfit));
    }
  }
}

/** Height of a character's head top (for icons above it). */
export const HEAD_TOP = 1.78;
