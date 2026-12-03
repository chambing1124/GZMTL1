import * as THREE from 'three';
import { hash01 } from '../../core/geo';
import type { XY } from './tileTypes';
const W = (p: XY): XY => [p[0], -p[1]];
function signedArea(p: XY[]) {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i];
    const [x2, y2] = p[(i + 1) % p.length];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}
const ensureCCW = (p: XY[]) => (signedArea(p) < 0 ? [...p].reverse() : p);
const ensureCW = (p: XY[]) => (signedArea(p) > 0 ? [...p].reverse() : p);

export function scaleUV(g: THREE.BufferGeometry, su: number, sv: number) {
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
}

/**
 * Wall quads for a CCW footprint (tile coords) from z0 to z1. UVs in facade tiles: u along the
 * perimeter (restarting per wall so windows line up at corners), v up from the ground.
 * A per-building random u offset avoids identical neighbours.
 */
export function extrudeWalls(
  poly: XY[],
  z0: number,
  z1: number,
  tileSize: { u: number; v: number },
  seed: number,
  /** optional filter: the parts of edge a-b (wall top z1) that should be drawn */
  keep?: (a: XY, b: XY, top: number) => Array<[XY, XY]>,
): THREE.BufferGeometry[] | null {
  const n = poly.length;
  if (n < 3) return null;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const uOff = Math.floor(hash01(seed) * 4) * 0.5;
  for (let i = 0; i < n; i++) {
    const e0 = poly[i], e1 = poly[(i + 1) % n];
    if (Math.hypot(e1[0] - e0[0], e1[1] - e0[1]) < 0.05) continue;
    for (const [a, b] of keep ? keep(e0, e1, z1) : [[e0, e1] as [XY, XY]]) {
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      if (len < 0.05) continue;
      // outward normal for CCW polygon in tile space is (dy, -dx); in world (x, -y) => (dy, 0, dx)
      const nx = dy / len, nz = dx / len;
      const base = pos.length / 3;
      const [ax, az] = W(a), [bx, bz] = W(b);
      pos.push(ax, z0, az, bx, z0, bz, bx, z1, bz, ax, z1, az);
      for (let k = 0; k < 4; k++) nor.push(nx, 0, nz);
      // snap u span to whole bays when walls are long enough so windows are not cut mid-way
      const bays = Math.max(1, Math.round(len / (tileSize.u / 2)));
      const u1 = len > 3 ? bays / 2 : len / tileSize.u;
      uv.push(uOff, z0 / tileSize.v, uOff + u1, z0 / tileSize.v, uOff + u1, z1 / tileSize.v, uOff, z1 / tileSize.v);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return [g];
}

/** Horizontal polygon (with holes) at height y, UV in metres / tile. */
export function flatPolygon(poly: XY[], holes: XY[][], y: number, tile: number): THREE.BufferGeometry | null {
  if (poly.length < 3) return null;
  const contour = ensureCCW(poly).map(([x, z]) => new THREE.Vector2(x, z));
  const hs = (holes || []).filter((hh) => hh.length >= 3).map((hh) => ensureCW(hh).map(([x, z]) => new THREE.Vector2(x, z)));
  let tris: number[][];
  try {
    tris = THREE.ShapeUtils.triangulateShape(contour, hs);
  } catch {
    return null;
  }
  if (!tris.length) return null;
  const all = [...contour, ...hs.flat()];
  const pos: number[] = [];
  const uv: number[] = [];
  for (const v of all) {
    pos.push(v.x, y, -v.y);
    uv.push(v.x / tile, v.y / tile);
  }
  const idx: number[] = [];
  for (const t of tris) idx.push(t[0], t[1], t[2]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  faceUp(g);
  return g;
}

/** Polyline ribbon of given width at height y; u across (0..width/tile), v along length/tile. */
export function ribbon(pts: XY[], width: number, y: number, tile: number): THREE.BufferGeometry | null {
  if (pts.length < 2) return null;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const hw = width / 2;
  let acc = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1];
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    // miter-limited offset
    let scale = 1;
    if (i > 0 && i < pts.length - 1) {
      const d1x = p[0] - a[0], d1y = p[1] - a[1];
      const l1 = Math.hypot(d1x, d1y) || 1;
      const cos = (d1x / l1) * tx + (d1y / l1) * ty;
      scale = Math.min(2, 1 / Math.max(0.5, Math.sqrt((1 + cos) / 2)));
    }
    const nx = -ty * hw * scale, ny = tx * hw * scale;
    if (i > 0) acc += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
    pos.push(p[0] + nx, y, -(p[1] + ny), p[0] - nx, y, -(p[1] - ny));
    uv.push(0, acc / tile, width / tile, acc / tile);
    if (i > 0) {
      const k = (i - 1) * 2;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  faceUp(g);
  return g;
}

/** Flip triangle winding of a horizontal indexed geometry if it faces down. */
function faceUp(g: THREE.BufferGeometry) {
  const n = g.attributes.normal as THREE.BufferAttribute;
  let sum = 0;
  for (let i = 0; i < n.count; i++) sum += n.getY(i);
  if (sum >= 0 || !g.index) return;
  const ix = g.index.array as Uint16Array | Uint32Array;
  for (let i = 0; i < ix.length; i += 3) {
    const tmp = ix[i + 1];
    ix[i + 1] = ix[i + 2];
    ix[i + 2] = tmp;
  }
  g.index.needsUpdate = true;
  g.computeVertexNormals();
}

/** Thin rail bar offset sideways from the track centreline. */
export function railLine(pts: XY[], offset: number): THREE.BufferGeometry | null {
  const off: XY[] = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const tx = b[0] - a[0], ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    return [p[0] - (ty / l) * offset, p[1] + (tx / l) * offset];
  });
  return ribbon(off, 0.07, 0.24, 1);
}


/** Shared instanced unit primitives for repeated details and distant massing. */
export class InstanceBatch {
  private matrices: THREE.Matrix4[] = [];
  private colors: THREE.Color[] = [];
  private transform = new THREE.Object3D();
  put(x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0, color = 0xffffff) {
    this.transform.position.set(x,y,-z);
    this.transform.scale.set(w,h,d);
    this.transform.rotation.set(0,yaw,0);
    this.transform.updateMatrix();
    this.matrices.push(this.transform.matrix.clone());
    this.colors.push(new THREE.Color(color));
  }
  mesh(geometry: THREE.BufferGeometry, material: THREE.Material, name: string, shadows = true) {
    const mesh = new THREE.InstancedMesh(geometry,material,this.matrices.length);
    mesh.name = name;
    this.matrices.forEach((m,i) => { mesh.setMatrixAt(i,m); mesh.setColorAt(i,this.colors[i]); });
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    mesh.computeBoundingSphere();
    return mesh;
  }
}
