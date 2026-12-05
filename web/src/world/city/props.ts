import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../../core/geo';
import type { Tile, TileRoad, XY } from './tileTypes';

// ===================================================================== spatial helpers
function pointInPoly(x: number, y: number, poly: XY[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Grid index over building footprints and road ribbons to reject prop positions. */
export class Occupancy {
  private cells = new Map<string, XY[][]>();
  private roads: Array<{ a: XY; b: XY; hw: number }> = [];
  private roadCells = new Map<string, number[]>();
  constructor(
    polys: XY[][],
    roads: TileRoad[],
    private readonly cell = 20,
  ) {
    for (const p of polys) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const [x, y] of p) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
      for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++)
        for (let j = Math.floor(y0 / cell); j <= Math.floor(y1 / cell); j++) {
          const k = i + ',' + j;
          (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(p);
        }
    }
    for (const r of roads) {
      const walk = ['footway', 'path', 'pedestrian', 'cycleway'].includes(r.hw);
      if (walk || r.bridge || r.layer < 0) continue;
      for (let i = 1; i < r.pts.length; i++) {
        const idx = this.roads.length;
        const a = r.pts[i - 1], b = r.pts[i];
        this.roads.push({ a, b, hw: (r.w || 4) / 2 });
        const x0 = Math.min(a[0], b[0]) - 10, x1 = Math.max(a[0], b[0]) + 10;
        const y0 = Math.min(a[1], b[1]) - 10, y1 = Math.max(a[1], b[1]) + 10;
        for (let ci = Math.floor(x0 / cell); ci <= Math.floor(x1 / cell); ci++)
          for (let cj = Math.floor(y0 / cell); cj <= Math.floor(y1 / cell); cj++) {
            const k = ci + ',' + cj;
            (this.roadCells.get(k) ?? this.roadCells.set(k, []).get(k)!).push(idx);
          }
      }
    }
  }
  inBuilding(x: number, y: number, pad = 0) {
    const k = Math.floor(x / this.cell) + ',' + Math.floor(y / this.cell);
    const arr = this.cells.get(k);
    if (!arr) return false;
    for (const p of arr) {
      if (pointInPoly(x, y, p)) return true;
      if (pad > 0 && (pointInPoly(x + pad, y, p) || pointInPoly(x - pad, y, p) || pointInPoly(x, y + pad, p) || pointInPoly(x, y - pad, p))) return true;
    }
    return false;
  }
  onRoad(x: number, y: number, pad = 0.4) {
    const k = Math.floor(x / this.cell) + ',' + Math.floor(y / this.cell);
    for (const i of this.roadCells.get(k) ?? []) {
      const { a, b, hw } = this.roads[i];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const l2 = dx * dx + dy * dy || 1;
      let t = ((x - a[0]) * dx + (y - a[1]) * dy) / l2;
      t = Math.max(0, Math.min(1, t));
      const px = a[0] + dx * t, py = a[1] + dy * t;
      if (Math.hypot(x - px, y - py) < hw + pad) return true;
    }
    return false;
  }
}

// ===================================================================== tree geometry
/** mergeGeometries needs all-indexed or all-non-indexed inputs. */
const ni = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g);
const merge = (parts: THREE.BufferGeometry[]) => {
  const out = mergeGeometries(parts.map(ni), false)!;
  out.computeVertexNormals();
  return out;
};
/** Low-detail person (scale reference only): torso, legs, head; ~1.0 at unit scale = 1.7 m. */
export function personGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const legs = new THREE.CapsuleGeometry(0.12, 0.62, 2, 6);
  legs.scale(1.45, 1, 0.9);
  legs.translate(0, 0.45, 0);
  const torso = new THREE.CapsuleGeometry(0.19, 0.42, 3, 8);
  torso.scale(1, 1, 0.66);
  torso.translate(0, 1.16, 0);
  const head = new THREE.SphereGeometry(0.115, 10, 8);
  head.translate(0, 1.6, 0.01);
  const arms = new THREE.CapsuleGeometry(0.055, 0.5, 2, 5);
  const armL = arms.clone().translate(-0.25, 1.1, 0);
  const armR = arms.translate(0.25, 1.1, 0);
  for (const g of [legs, torso, head, armL, armR]) {
    g.deleteAttribute('uv');
    parts.push(g);
  }
  const m = merge(parts);
  m.scale(1, 1.7 / 1.72, 1);
  return m;
}

const CLOTHES = [0x3f6fa8, 0xd8d4cc, 0x2f3338, 0xb2463c, 0x5d7a52, 0xe0b347, 0x6b5f57, 0x4d5560, 0xf0efe9, 0x7a4f7e];

export interface Walker {
  idx: number;
  pts: XY[];
  seg: number;
  t: number;
  speed: number;
  dir: 1 | -1;
  height: number;
}

export interface PropsResult {
  group: THREE.Group;
  people: THREE.InstancedMesh;
  walkers: Walker[];
  update: (dt: number) => void;
}

/**
 * Street trees along roads and in parks, street lamps on main roads, and a sprinkling of
 * low-detail pedestrians (some walking along footways) as human-scale reference.
 */
export function buildProps(tile: Tile, occ: Occupancy, opts: { treeDensity?: number; people?: number; avoid?: XY[] } = {}): PropsResult {
  const group = new THREE.Group();
  group.name = 'props';
  const r = rng(tile.key.charCodeAt(0) * 131 + tile.key.length);
  const half = tile.half - 6;
  const inside = (x: number, y: number) => Math.abs(x) < half && Math.abs(y) < half;
  const avoid = opts.avoid ?? [];
  const nearAvoid = (x: number, y: number, d: number) => avoid.some((a) => Math.hypot(a[0] - x, a[1] - y) < d);
  const m=new THREE.Matrix4(),q=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0);
  // Exterior furniture is shipped as Blender GPU instances. Walkers stay live here.
  // ---------------------------------------------------------------- people
  const walkRoads = tile.roads.filter((rd) => ['footway', 'pedestrian', 'living_street', 'residential', 'path'].includes(rd.hw) && rd.pts.length >= 2);
  const N = opts.people ?? 90;
  const people = new THREE.InstancedMesh(personGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.85 }), N);
  people.name = 'people';
  people.castShadow = true;
  const walkers: Walker[] = [];
  const col = new THREE.Color();
  let placed = 0;
  for (let k = 0; k < N * 4 && placed < N && walkRoads.length; k++) {
    const rd = walkRoads[Math.floor(r() * walkRoads.length)];
    const seg = Math.floor(r() * (rd.pts.length - 1));
    const t = r();
    const a = rd.pts[seg], b = rd.pts[seg + 1];
    const lateral = rd.hw === 'residential' || rd.hw === 'living_street' ? ((rd.w || 6) / 2 + 0.8) * (r() < 0.5 ? -1 : 1) : (r() - 0.5) * 1.2;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const x = a[0] + (b[0] - a[0]) * t + (-(b[1] - a[1]) / len) * lateral;
    const y = a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / len) * lateral;
    if (!inside(x, y) || occ.inBuilding(x, y, 0.4) || nearAvoid(x, y, 7)) continue;
    const height = 0.9 + r() * 0.12;
    const walking = r() < 0.45 && rd.hw !== 'residential';
    if (walking) walkers.push({ idx: placed, pts: rd.pts, seg, t, speed: 1.1 + r() * 0.4, dir: r() < 0.5 ? 1 : -1, height });
    const rot = Math.atan2(-(b[0] - a[0]), -(b[1] - a[1])) + (walking ? 0 : (r() - 0.5) * 3);
    m.compose(new THREE.Vector3(x, 0, -y), q.setFromAxisAngle(up, rot), new THREE.Vector3(1, height, 1));
    people.setMatrixAt(placed, m);
    people.setColorAt(placed, col.setHex(CLOTHES[Math.floor(r() * CLOTHES.length)]));
    placed++;
  }
  people.count = placed;
  people.computeBoundingSphere();
  if (people.boundingSphere) people.boundingSphere.radius = tile.half * 1.5;
  group.add(people);

  const p0 = new THREE.Vector3();
  const scl = new THREE.Vector3(1, 1, 1);
  const update = (dt: number) => {
    if (!walkers.length) return;
    for (const w of walkers) {
      const a = w.pts[w.seg], b = w.pts[w.seg + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      w.t += (w.dir * w.speed * dt) / len;
      if (w.t > 1 || w.t < 0) {
        const nextSeg = w.seg + w.dir;
        if (nextSeg < 0 || nextSeg >= w.pts.length - 1) {
          w.dir = (w.dir * -1) as 1 | -1;
          w.t = Math.min(1, Math.max(0, w.t));
        } else {
          w.seg = nextSeg;
          w.t = w.dir > 0 ? 0 : 1;
        }
        continue;
      }
      const x = a[0] + (b[0] - a[0]) * w.t, y = a[1] + (b[1] - a[1]) * w.t;
      const heading = Math.atan2(-(b[0] - a[0]) * w.dir, -(b[1] - a[1]) * w.dir);
      p0.set(x, 0, -y);
      scl.set(1, w.height, 1);
      m.compose(p0, q.setFromAxisAngle(up, heading), scl);
      people.setMatrixAt(w.idx, m);
    }
    people.instanceMatrix.needsUpdate = true;
  };
  return { group, people, walkers, update };
}
