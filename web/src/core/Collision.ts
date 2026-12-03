import * as THREE from 'three';

/** A wall segment in the horizontal plane (three.js X/Z). */
export interface Seg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  /** A wall can be switched off without rebuilding the grid (an open gate). */
  enabled?: boolean;
}

/**
 * 2D collision world for a walking player: circle vs. wall segments with sliding.
 * Worlds here are flat (platform, streets), so a top-down solver is enough and very cheap.
 * Segments are bucketed in a uniform grid for O(1) neighbourhood queries.
 */
export interface Disc {
  x: number;
  z: number;
  r: number;
}

export class CollisionWorld {
  private cells = new Map<string, Seg[]>();
  private all: Seg[] = [];
  private discList: Disc[] = [];
  private discCells = new Map<string, Disc[]>();
  constructor(readonly cell = 6) {}

  get size() {
    return this.all.length;
  }

  /** every wall segment (read-only; used to rasterise a walk grid for route guidance) */
  segments(): readonly Seg[] {
    return this.all;
  }

  /** every round obstacle (read-only; worlds that rebuild must copy these too) */
  discs(): readonly Disc[] {
    return this.discList;
  }

  clear() {
    this.cells.clear();
    this.all = [];
    this.discList = [];
    this.discCells.clear();
  }

  /** Round obstacle (a column): exact footprint and a clean push-out from the centre. */
  addDisc(x: number, z: number, r: number) {
    const d: Disc = { x, z, r };
    this.discList.push(d);
    const c = this.cell;
    const k = Math.floor(x / c) + ',' + Math.floor(z / c);
    let arr = this.discCells.get(k);
    if (!arr) this.discCells.set(k, (arr = []));
    arr.push(d);
  }

  /** Keep only segments matching predicate; rebuilds the spatial buckets. */
  filterSegments(predicate: (s: Seg) => boolean) {
    const kept = this.all.filter(predicate);
    const keepDiscs = this.discList.slice();
    this.clear();
    for (const s of kept) this.addSegment(s.ax, s.az, s.bx, s.bz);
    for (const d of keepDiscs) this.addDisc(d.x, d.z, d.r);
  }

  addSegment(ax: number, az: number, bx: number, bz: number): Seg {
    const s: Seg = { ax, az, bx, bz };
    this.all.push(s);
    const c = this.cell;
    const x0 = Math.floor(Math.min(ax, bx) / c), x1 = Math.floor(Math.max(ax, bx) / c);
    const z0 = Math.floor(Math.min(az, bz) / c), z1 = Math.floor(Math.max(az, bz) / c);
    for (let i = x0; i <= x1; i++)
      for (let j = z0; j <= z1; j++) {
        const k = i + ',' + j;
        let arr = this.cells.get(k);
        if (!arr) this.cells.set(k, (arr = []));
        arr.push(s);
      }
    return s;
  }

  /** Polygon given in world X/Z pairs. */
  addPolygon(pts: Array<[number, number]>, closed = true) {
    const n = pts.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      this.addSegment(a[0], a[1], b[0], b[1]);
    }
  }

  /** Oriented box footprint centred at (cx, cz) with size w (local X) by d (local Z), rotated by yaw. */
  addBox(cx: number, cz: number, w: number, d: number, yaw = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const hw = w / 2, hd = d / 2;
    const corners: Array<[number, number]> = [
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [-hw, hd],
    ].map(([x, z]) => [cx + x * c + z * s, cz - x * s + z * c]);
    this.addPolygon(corners, true);
  }

  /** Adds the XZ footprint (bounding box in local space, transformed) of a mesh. */
  addMeshFootprint(mesh: THREE.Object3D) {
    mesh.updateWorldMatrix(true, false);
    const box = new THREE.Box3();
    const geom = (mesh as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (!geom) return;
    if (!geom.boundingBox) geom.computeBoundingBox();
    box.copy(geom.boundingBox!);
    const m = mesh.matrixWorld;
    const p = (x: number, z: number): [number, number] => {
      const v = new THREE.Vector3(x, 0, z).applyMatrix4(m);
      return [v.x, v.z];
    };
    this.addPolygon([p(box.min.x, box.min.z), p(box.max.x, box.min.z), p(box.max.x, box.max.z), p(box.min.x, box.max.z)]);
  }

  private nearDiscs(x: number, z: number, r: number): Set<Disc> {
    const c = this.cell;
    const out = new Set<Disc>();
    const x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c);
    const z0 = Math.floor((z - r) / c), z1 = Math.floor((z + r) / c);
    for (let i = x0; i <= x1; i++)
      for (let j = z0; j <= z1; j++) {
        const arr = this.discCells.get(i + ',' + j);
        if (arr) for (const d of arr) out.add(d);
      }
    return out;
  }

  private near(x: number, z: number, r: number): Set<Seg> {
    const c = this.cell;
    const out = new Set<Seg>();
    const x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c);
    const z0 = Math.floor((z - r) / c), z1 = Math.floor((z + r) / c);
    for (let i = x0; i <= x1; i++)
      for (let j = z0; j <= z1; j++) {
        const arr = this.cells.get(i + ',' + j);
        if (arr) for (const s of arr) out.add(s);
      }
    return out;
  }

  /** Push a circle at pos (X/Z) out of all segments and discs; mutates pos. Returns true if it collided. */
  resolve(pos: THREE.Vector3, radius: number): boolean {
    let hit = false;
    for (let iter = 0; iter < 4; iter++) {
      let moved = false;
      for (const d of this.nearDiscs(pos.x, pos.z, radius + 1)) {
        const dx = pos.x - d.x, dz = pos.z - d.z;
        const dist = Math.hypot(dx, dz), min = d.r + radius;
        if (dist < min) {
          if (dist < 1e-6) { pos.x += min; pos.z += 0; }
          else { pos.x += (dx / dist) * (min - dist); pos.z += (dz / dist) * (min - dist); }
          moved = hit = true;
        }
      }
      for (const s of this.near(pos.x, pos.z, radius + 0.5)) {
        if (s.enabled === false) continue;
        const dx = s.bx - s.ax, dz = s.bz - s.az;
        const len2 = dx * dx + dz * dz;
        let t = len2 > 1e-9 ? ((pos.x - s.ax) * dx + (pos.z - s.az) * dz) / len2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const cx = s.ax + dx * t, cz = s.az + dz * t;
        let ox = pos.x - cx, oz = pos.z - cz;
        const d2 = ox * ox + oz * oz;
        if (d2 < radius * radius) {
          let d = Math.sqrt(d2);
          if (d < 1e-6) {
            // exactly on the line: push along the segment normal
            ox = -dz;
            oz = dx;
            d = Math.hypot(ox, oz) || 1;
            ox /= d;
            oz /= d;
            pos.x += ox * radius;
            pos.z += oz * radius;
          } else {
            const push = radius - d;
            pos.x += (ox / d) * push;
            pos.z += (oz / d) * push;
          }
          moved = hit = true;
        }
      }
      if (!moved) break;
    }
    return hit;
  }

  /** True when the straight move from a to b crosses any wall (used to block tunnelling at speed). */
  crosses(ax: number, az: number, bx: number, bz: number): boolean {
    const r = Math.hypot(bx - ax, bz - az);
    for (const d of this.nearDiscs((ax + bx) / 2, (az + bz) / 2, r / 2 + 1)) {
      const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz;
      let t = len2 > 1e-9 ? ((d.x - ax) * dx + (d.z - az) * dz) / len2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      if (Math.hypot(ax + dx * t - d.x, az + dz * t - d.z) < d.r) return true;
    }
    for (const s of this.near((ax + bx) / 2, (az + bz) / 2, r / 2 + 0.5)) {
      if (s.enabled === false) continue;
      if (segIntersect(ax, az, bx, bz, s.ax, s.az, s.bx, s.bz)) return true;
    }
    return false;
  }
}

function segIntersect(p0x: number, p0z: number, p1x: number, p1z: number, q0x: number, q0z: number, q1x: number, q1z: number) {
  const d = (p1x - p0x) * (q1z - q0z) - (p1z - p0z) * (q1x - q0x);
  if (Math.abs(d) < 1e-12) return false;
  const u = ((q0x - p0x) * (q1z - q0z) - (q0z - p0z) * (q1x - q0x)) / d;
  const v = ((q0x - p0x) * (p1z - p0z) - (q0z - p0z) * (p1x - p0x)) / d;
  return u > 0 && u < 1 && v > 0 && v < 1;
}
