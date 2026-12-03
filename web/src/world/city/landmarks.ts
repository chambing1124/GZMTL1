import * as THREE from 'three';
import type { Assets } from '../../core/Assets';
import type { CollisionWorld } from '../../core/Collision';
import { compassToYaw, tileToWorld } from '../../core/geo';
import type { Station } from '../../api/types';
import type { Tile, XY } from './tileTypes';
import { furnishChenHall } from './chenInterior';

export interface LandmarkContext {
  assets: Assets;
  station: Station;
  tile: Tile;
  collision: CollisionWorld;
}

export interface LandmarkResult {
  group: THREE.Group;
  /** OSM buildings replaced by the landmarks */
  replaces: Set<number>;
  /** landmark footprints in tile coords, so street props keep out */
  footprints: XY[][];
  /** walkable height at a world point (raised floors, steps), null where no landmark floor is */
  floorAt: (x: number, z: number, fromY: number) => number | null;
}

/** World-space triangles of every mesh under root (9 floats each). */
function worldTriangles(root: THREE.Object3D): Float32Array {
  root.updateMatrixWorld(true);
  const out: number[] = [];
  const v = new THREE.Vector3();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    const mat = m.material as THREE.Material;
    if (mat && (mat as THREE.MeshStandardMaterial).alphaTest > 0) return; // crest cards on the ridges
    const pos = m.geometry.attributes.position as THREE.BufferAttribute;
    const idx = m.geometry.index;
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m.matrixWorld);
      out.push(v.x, v.y, v.z);
    }
  });
  return new Float32Array(out);
}

/** Height of the floor that covers most area (the courtyard / ground the model stands on). */
function mainFloor(t: Float32Array): number {
  const bins = new Map<number, number>();
  for (let i = 0; i < t.length; i += 9) {
    const ux = t[i + 3] - t[i], uy = t[i + 4] - t[i + 1], uz = t[i + 5] - t[i + 2];
    const vx = t[i + 6] - t[i], vy = t[i + 7] - t[i + 1], vz = t[i + 8] - t[i + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const a = Math.hypot(nx, ny, nz);
    if (a < 1e-9 || ny / a < 0.95) continue;
    const k = Math.round(((t[i + 1] + t[i + 4] + t[i + 7]) / 3) * 20) / 20;
    bins.set(k, (bins.get(k) ?? 0) + a / 2);
  }
  let best = 0, area = -1;
  for (const [k, a] of bins) if (a > area) (best = k), (area = a);
  return best;
}

/**
 * Walls at walking height straight from the model: steep faces at least 0.7 m tall that start within
 * 1.3 m of the ground (or of a raised floor), cut at knee height. Low steps and thresholds stay
 * walkable, lintels and eaves over door openings do not block, and nothing is invisible.
 */
function wallSegments(t: Float32Array, skip: (x: number, z: number, y: number) => boolean, base: (x: number, z: number, y: number) => number): number[] {
  const floorBelow = (x: number, z: number, y: number) => base(x, z, y);
  const segs: number[] = [];
  for (let i = 0; i < t.length; i += 9) {
    const ux = t[i + 3] - t[i], uy = t[i + 4] - t[i + 1], uz = t[i + 5] - t[i + 2];
    const vx = t[i + 6] - t[i], vy = t[i + 7] - t[i + 1], vz = t[i + 8] - t[i + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const a = Math.hypot(nx, ny, nz);
    if (a < 1e-9 || Math.abs(ny / a) > 0.35) continue;
    const y0 = Math.min(t[i + 1], t[i + 4], t[i + 7]), y1 = Math.max(t[i + 1], t[i + 4], t[i + 7]);
    if (y1 - y0 < 0.7 || y0 > 2.6) continue;
    const h = y0 + Math.min(0.6, (y1 - y0) * 0.5);
    const p: number[] = [];
    for (const [a0, b0] of [
      [0, 3],
      [3, 6],
      [6, 0],
    ]) {
      const ya = t[i + a0 + 1], yb = t[i + b0 + 1];
      if ((ya - h) * (yb - h) < 0) {
        const f = (h - ya) / (yb - ya);
        p.push(t[i + a0] + f * (t[i + b0] - t[i + a0]), t[i + a0 + 2] + f * (t[i + b0 + 2] - t[i + a0 + 2]));
      }
    }
    if (p.length !== 4 || Math.hypot(p[2] - p[0], p[3] - p[1]) < 0.03) continue;
    const mx = (p[0] + p[2]) / 2, mz = (p[1] + p[3]) / 2;
    // must start within 1.3 m of the floor it stands on (ground or a raised floor), else it is a lintel / eave
    if (y0 - base(mx, mz, y0) > 1.3) continue;
    // a face that does not rise a step above the floor on either side is buried (e.g. where two
    // platforms of the same height meet): nothing to bump into
    const hx = nx / a, hz = nz / a, hl = Math.hypot(hx, hz) || 1;
    const sx = (hx / hl) * 0.6, sz = (hz / hl) * 0.6; // past any coping overhang
    const fa = floorBelow(mx + sx, mz + sz, y1), fb = floorBelow(mx - sx, mz - sz, y1);
    if (y1 - fa < 0.45 && y1 - fb < 0.45) continue;
    if (skip(mx, mz, h)) continue;
    segs.push(...p);
  }
  return segs;
}

/** Upward faces above the ground (floors, steps, platforms) in a 2 m bucket grid for point queries. */
class FloorIndex {
  private cells = new Map<string, number[]>();
  private tris: number[] = [];
  add(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number) {
    const id = this.tris.length;
    this.tris.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    const x0 = Math.floor(Math.min(ax, bx, cx) / 2), x1 = Math.floor(Math.max(ax, bx, cx) / 2);
    const z0 = Math.floor(Math.min(az, bz, cz) / 2), z1 = Math.floor(Math.max(az, bz, cz) / 2);
    for (let x = x0; x <= x1; x++)
      for (let z = z0; z <= z1; z++) {
        const k = x + ',' + z;
        (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(id);
      }
  }
  /** highest floor at (x, z) no more than `step` above fromY */
  at(x: number, z: number, fromY: number, step = 0.45): number | null {
    const ids = this.cells.get(Math.floor(x / 2) + ',' + Math.floor(z / 2));
    if (!ids) return null;
    let best: number | null = null;
    const t = this.tris;
    for (const i of ids) {
      const ax = t[i], az = t[i + 2], bx = t[i + 3], bz = t[i + 5], cx = t[i + 6], cz = t[i + 8];
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-9) continue;
      const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
      const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      const l3 = 1 - l1 - l2;
      if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
      const y = l1 * t[i + 1] + l2 * t[i + 4] + l3 * t[i + 7];
      if (y > fromY + step) continue;
      if (best === null || y > best) best = y;
    }
    return best;
  }
}

/**
 * Hero landmarks modelled in Blender (e.g. the Chen Clan Academy, scripts/20_chen_hall.py).
 * Content gives the placement (tile x/y, compass heading of the model's front) and the radius within
 * which generic OSM extrusions are replaced. The model is set down so its main floor meets the street,
 * and its walls, floors and steps come from its own geometry (the shipped collision boxes did not match
 * the model: mirrored front to back, and boxes on open corridors).
 */
export async function buildLandmarks(ctx: LandmarkContext): Promise<LandmarkResult> {
  const group = new THREE.Group();
  group.name = 'landmarks';
  const replaces = new Set<number>();
  const footprints: XY[][] = [];
  const floors = new FloorIndex();
  for (const lm of ctx.station.landmarks as Array<any>) {
    const url: string | undefined = typeof lm.visual === 'string' && lm.visual.endsWith('.glb') ? lm.visual : undefined;
    if (!url || !(await ctx.assets.exists(url))) continue;
    const gltf = await ctx.assets.gltf(url);
    const obj = gltf.scene.clone(true);
    const pos = tileToWorld(lm.x, lm.y);
    // model front faces +Z (south) at yaw 0; heading is the compass direction the front should face
    const yaw = -compassToYaw(180) + compassToYaw(lm.heading ?? 180);
    obj.position.copy(pos);
    obj.rotation.y = yaw;
    obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    group.add(obj);
    // set the model down on the street: its main floor 4 cm above the ground plane and paved areas
    let tris = worldTriangles(obj);
    const lift = typeof lm.lift === 'number' ? lm.lift : -mainFloor(tris) + 0.04;
    obj.position.y += lift;
    for (let i = 1; i < tris.length; i += 3) tris[i] += lift;
    // per-model fit-out: stairs, furniture, exhibits (they add their own geometry, colliders and floors)
    const fit = url.includes('SM_ChenHall') ? furnishChenHall(obj, ctx.collision) : null;
    if (fit) tris = fit.trim(tris);
    for (let i = 0; i < tris.length; i += 9) {
      const ux = tris[i + 3] - tris[i], uy = tris[i + 4] - tris[i + 1], uz = tris[i + 5] - tris[i + 2];
      const vx = tris[i + 6] - tris[i], vy = tris[i + 7] - tris[i + 1], vz = tris[i + 8] - tris[i + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const a = Math.hypot(nx, ny, nz);
      const yc = (tris[i + 1] + tris[i + 4] + tris[i + 7]) / 3;
      // horizontal either way up: some of the model's slabs are wound downwards
      if (a > 1e-9 && Math.abs(ny / a) > 0.9 && yc > 0.06 && yc < 2.5) floors.add(tris[i], tris[i + 1], tris[i + 2], tris[i + 3], tris[i + 4], tris[i + 5], tris[i + 6], tris[i + 7], tris[i + 8]);
    }
    for (const f of fit?.floors ?? []) floors.add(...f);
    // walls after floors: a wall counts from the floor under it
    const segs = wallSegments(tris, fit?.skipWall ?? (() => false), (x, z, y) => floors.at(x, z, y, 0.05) ?? 0);
    for (let i = 0; i < segs.length; i += 4) ctx.collision.addSegment(segs[i], segs[i + 1], segs[i + 2], segs[i + 3]);
    // footprint (tile coords) from the model's bounds, for street props
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const c of obj.children) box.expandByObject(c);
    const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
    const local = box.clone().applyMatrix4(inv);
    footprints.push(
      [
        [local.min.x, local.min.z],
        [local.max.x, local.min.z],
        [local.max.x, local.max.z],
        [local.min.x, local.max.z],
      ].map(([x, z]) => {
        const w = new THREE.Vector3(x, 0, z).applyMatrix4(obj.matrixWorld);
        return [w.x, -w.z] as XY;
      }),
    );
    const r = lm.replaceRadius ?? 0;
    if (r > 0) {
      for (const b of ctx.tile.buildings) {
        const cx = b.poly.reduce((a, p) => a + p[0], 0) / b.poly.length;
        const cy = b.poly.reduce((a, p) => a + p[1], 0) / b.poly.length;
        if (Math.hypot(cx - lm.x, cy - lm.y) < r) replaces.add(b.id);
      }
    }
  }
  return { group, replaces, footprints, floorAt: (x, z, fromY) => floors.at(x, z, fromY) };
}
