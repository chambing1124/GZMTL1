import * as THREE from 'three';

/** A wall segment in the horizontal plane (three.js X/Z). */
export interface Seg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  /** 墙体竖直范围（米）。不给 = 无限高（旧行为）。有高度后，上层楼板与下层站台互不干扰。 */
  y0?: number;
  y1?: number;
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
  /** 竖直范围（米），不给 = 无限高 */
  y0?: number;
  y1?: number;
}

export class CollisionWorld {
  private cells = new Map<string, Seg[]>();
  private all: Seg[] = [];
  private discList: Disc[] = [];
  /** 动态障碍（行人、车辆）：每帧更新，数量少，不做空间索引 */
  private dynamic: Disc[] = [];
  private discCells = new Map<string, Disc[]>();
  readonly cell: number;
  constructor(cell = 6) {
    this.cell = cell;
  }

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

  /** 每帧刷新动态障碍（NPC/车辆），用于"人不能穿过人" */
  setDynamic(list: Disc[]) {
    this.dynamic = list;
  }

  get dynamicCount() {
    return this.dynamic.length;
  }

  clear() {
    this.cells.clear();
    this.all = [];
    this.discList = [];
    this.dynamic = [];
    this.discCells.clear();
  }

  /** Round obstacle (a column): exact footprint and a clean push-out from the centre. */
  addDisc(x: number, z: number, r: number, y0?: number, y1?: number) {
    const d: Disc = y0 === undefined && y1 === undefined ? { x, z, r } : { x, z, r, y0, y1 };
    this.discList.push(d);
    // 登记到圆覆盖到的**每一个**格子：只登记中心格时，半径大于格宽的柱子会在邻格查询里漏掉（穿柱/空气墙）
    const c = this.cell;
    const x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c);
    const z0 = Math.floor((z - r) / c), z1 = Math.floor((z + r) / c);
    for (let i = x0; i <= x1; i++)
      for (let j = z0; j <= z1; j++) {
        const k = i + ',' + j;
        let arr = this.discCells.get(k);
        if (!arr) this.discCells.set(k, (arr = []));
        arr.push(d);
      }
  }

  /** 整份复制（含竖直范围）。场景之间搬碰撞时一律用它，别再手写只会搬 XZ 的循环。 */
  copyFrom(src: CollisionWorld) {
    for (const s of src.segments()) this.addSegment(s.ax, s.az, s.bx, s.bz, s.y0, s.y1);
    for (const d of src.discs()) this.addDisc(d.x, d.z, d.r, d.y0, d.y1);
  }

  /** Keep only segments matching predicate; rebuilds the spatial buckets. */
  filterSegments(predicate: (s: Seg) => boolean) {
    const kept = this.all.filter(predicate);
    this.reindex(kept);
  }

  /**
   * 把落在矩形内的墙段**剪掉**，矩形外的部分保留（门洞/院落开口用）。
   * 旧的 filterSegments 是按整段删除：一条横穿院子的长墙会被整体删掉，
   * 于是院子外侧留下缺口（空气墙/穿墙的常见来源）。这里做 Liang–Barsky 裁剪。
   */
  cutRect(x0: number, z0: number, x1: number, z1: number, include?: (s: Seg) => boolean) {
    const minX = Math.min(x0, x1), maxX = Math.max(x0, x1);
    const minZ = Math.min(z0, z1), maxZ = Math.max(z0, z1);
    const out: Seg[] = [];
    for (const s of this.all) {
      if (include && !include(s)) { out.push(s); continue; }
      const dx = s.bx - s.ax, dz = s.bz - s.az;
      if (Math.abs(dx) < 1e-6 && Math.abs(dz) < 1e-6) {
        // 退化成点：在矩形内就丢，否则保留
        if (!(s.ax > minX && s.ax < maxX && s.az > minZ && s.az < maxZ)) out.push(s);
        continue;
      }
      let t0 = 0, t1 = 1, keep = true;
      const p = [-dx, dx, -dz, dz];
      const q = [s.ax - minX, maxX - s.ax, s.az - minZ, maxZ - s.az];
      for (let i = 0; i < 4 && keep; i++) {
        if (Math.abs(p[i]) < 1e-9) {
          if (q[i] < 0) keep = false;          // 平行且在矩形外
          continue;
        }
        const t = q[i] / p[i];
        if (p[i] < 0) { if (t > t1) keep = false; else if (t > t0) t0 = t; }
        else { if (t < t0) keep = false; else if (t < t1) t1 = t; }
      }
      if (!keep || t0 >= t1) { out.push(s); continue; }   // 与矩形无交
      if (t0 > 1e-4) out.push({ ...s, ax: s.ax, az: s.az, bx: s.ax + dx * t0, bz: s.az + dz * t0, y0: s.y0, y1: s.y1 });
      if (t1 < 1 - 1e-4) out.push({ ...s, ax: s.ax + dx * t1, az: s.az + dz * t1, bx: s.bx, bz: s.bz, y0: s.y0, y1: s.y1 });
    }
    this.reindex(out);
  }

  addSegment(ax: number, az: number, bx: number, bz: number, y0?: number, y1?: number): Seg {
    const tr = (globalThis as any).__colTrace;
    if (tr) tr({ ax, az, bx, bz, y0, y1, stack: new Error().stack });
    // 退化成点的墙段没有碰撞意义，却会被当作 80m 高的"空气墙"拦人（CJC 曾出现 30 多段）
    if (Math.hypot(bx - ax, bz - az) < 0.05) return { ax, az, bx, bz, y0, y1 } as Seg;
    const s: Seg = y0 === undefined && y1 === undefined ? { ax, az, bx, bz } : { ax, az, bx, bz, y0, y1 };
    return this.indexSegment(s);
  }

  private reindex(segments: Seg[]) {
    // Rebuilding walls must not invalidate door handles, moving obstacles or discs.
    this.cells.clear();
    this.all = [];
    for (const s of segments) this.indexSegment(s);
  }

  private indexSegment(s: Seg) {
    const { ax, az, bx, bz } = s;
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
  addPolygon(pts: Array<[number, number]>, closed = true, y0?: number, y1?: number) {
    const n = pts.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      this.addSegment(a[0], a[1], b[0], b[1], y0, y1);
    }
  }

  /** Oriented box footprint centred at (cx, cz) with size w (local X) by d (local Z), rotated by yaw. */
  addBox(cx: number, cz: number, w: number, d: number, yaw = 0, y0?: number, y1?: number) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const hw = w / 2, hd = d / 2;
    const corners: Array<[number, number]> = [
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [-hw, hd],
    ].map(([x, z]) => [cx + x * c + z * s, cz - x * s + z * c]);
    this.addPolygon(corners, true, y0, y1);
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

  /** 玩家胶囊（脚底 feetY，身高 bodyH）是否与某个竖直范围相交；无高度信息视为无限高 */
  private static spans(y0: number | undefined, y1: number | undefined, feetY: number, bodyH: number): boolean {
    if (y0 === undefined && y1 === undefined) return true;
    const a0 = y0 ?? -Infinity, a1 = y1 ?? Infinity;
    return a1 > feetY + 0.05 && a0 < feetY + bodyH;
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
  resolve(pos: THREE.Vector3, radius: number, bodyH = 1.75): boolean {
    let hit = false;
    const feetY = pos.y;
    for (let iter = 0; iter < 4; iter++) {
      let moved = false;
      for (const d of this.dynamic) {
        if (!CollisionWorld.spans(d.y0, d.y1, feetY, bodyH)) continue;
        const dx = pos.x - d.x, dz = pos.z - d.z;
        const dist = Math.hypot(dx, dz), min = d.r + radius;
        if (dist < min && dist > 1e-6) { pos.x += (dx / dist) * (min - dist); pos.z += (dz / dist) * (min - dist); moved = hit = true; }
      }
      for (const d of this.nearDiscs(pos.x, pos.z, radius + 1)) {
        if (!CollisionWorld.spans(d.y0, d.y1, feetY, bodyH)) continue;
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
        if (!CollisionWorld.spans(s.y0, s.y1, feetY, bodyH)) continue;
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
  crosses(ax: number, az: number, bx: number, bz: number, radius = 0.3, feetY?: number, bodyH = 1.75): boolean {
    const r = Math.hypot(bx - ax, bz - az);
    const y = feetY ?? 0;
    for (const d of this.nearDiscs((ax + bx) / 2, (az + bz) / 2, r / 2 + radius + 1)) {
      if (feetY !== undefined && !CollisionWorld.spans(d.y0, d.y1, y, bodyH)) continue;
      const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz;
      let t = len2 > 1e-9 ? ((d.x - ax) * dx + (d.z - az) * dz) / len2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      if (t === 0 && len2 > 0) continue; // moving away or tangent
      if (Math.hypot(ax + dx * t - d.x, az + dz * t - d.z) < d.r + radius) return true;
    }
    for (const s of this.near((ax + bx) / 2, (az + bz) / 2, r / 2 + radius + 0.5)) {
      if (s.enabled === false) continue;
      if (feetY !== undefined && !CollisionWorld.spans(s.y0, s.y1, y, bodyH)) continue;
      // 有半径时用「线段-胶囊」近似：把墙段向两侧各扩 radius 后求交
      if (radius <= 1e-6 ? segIntersect(ax, az, bx, bz, s.ax, s.az, s.bx, s.bz)
        : segNear(ax, az, bx, bz, s.ax, s.az, s.bx, s.bz, radius)) return true;
    }
    return false;
  }
}

/** 两线段最近距离小于 r（碰撞用：给墙加半径） */
function segNear(p0x: number, p0z: number, p1x: number, p1z: number, q0x: number, q0z: number, q1x: number, q1z: number, r: number): boolean {
  if (segIntersect(p0x, p0z, p1x, p1z, q0x, q0z, q1x, q1z)) return true;
  const ptSeg = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => {
    const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz || 1;
    let t = ((x - ax) * dx + (z - az) * dz) / len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
  };
  const start = ptSeg(p0x, p0z, q0x, q0z, q1x, q1z);
  // A capsule touching a wall must still be able to slide along it or step away.
  if (start <= r + 1e-7 && (p1x !== p0x || p1z !== p0z)) {
    const x = q1x-q0x, z = q1z-q0z;
    const t = Math.max(0,Math.min(1,((p0x-q0x)*x+(p0z-q0z)*z)/(x*x+z*z || 1)));
    if ((p0x-q0x-t*x)*(p1x-p0x)+(p0z-q0z-t*z)*(p1z-p0z) >= -1e-10 && start > 1e-7) return false;
  }
  return start <= r
    || ptSeg(p1x, p1z, q0x, q0z, q1x, q1z) <= r
    || ptSeg(q0x, q0z, p0x, p0z, p1x, p1z) <= r
    || ptSeg(q1x, q1z, p0x, p0z, p1x, p1z) <= r;
}

function segIntersect(p0x: number, p0z: number, p1x: number, p1z: number, q0x: number, q0z: number, q1x: number, q1z: number) {
  const d = (p1x - p0x) * (q1z - q0z) - (p1z - p0z) * (q1x - q0x);
  if (Math.abs(d) < 1e-12) return false;
  const u = ((q0x - p0x) * (q1z - q0z) - (q0z - p0z) * (q1x - q0x)) / d;
  const v = ((q0x - p0x) * (p1z - p0z) - (q0z - p0z) * (p1x - p0x)) / d;
  return u > 0 && u < 1 && v > 0 && v < 1;
}
