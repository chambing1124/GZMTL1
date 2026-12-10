import * as THREE from 'three';

export interface WallSeg { ax: number; az: number; bx: number; bz: number }

/**
 * 从 GLB 的墙面网格生成碰撞段：内墙（墙身薄、面高、面长）沿长轴取中线。
 * 用于修复"地标内部墙壁可以穿过去"——这些模型的墙在 GLB 里本来就有，只是没碰撞。
 */
export function wallSegmentsFromModel(root: THREE.Object3D, opts: { maxSegs?: number; minHeight?: number; maxThickness?: number; minLength?: number } = {}): WallSeg[] {
  const maxSegs = opts.maxSegs ?? 600;
  const minHeight = opts.minHeight ?? 2.2;
  const maxThick = opts.maxThickness ?? 1.4;
  const minLen = opts.minLength ?? 2.0;
  const out: WallSeg[] = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry || out.length >= maxSegs) return;
    m.geometry.computeBoundingBox();
    const bb = m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld);
    const sx = bb.max.x - bb.min.x, sy = bb.max.y - bb.min.y, sz = bb.max.z - bb.min.z;
    if (sy < minHeight) return;
    const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
    if (sx >= sz) {
      if (sz > maxThick || sx < minLen) return;
      out.push({ ax: bb.min.x, az: cz, bx: bb.max.x, bz: cz });
    } else {
      if (sx > maxThick || sz < minLen) return;
      out.push({ ax: cx, az: bb.min.z, bx: cx, bz: bb.max.z });
    }
  });
  return out;
}

/**
 * 按三角面法线聚合墙面：把近垂直（|ny| < 0.45）且面积达标的三角面投影到 XZ，
 * 合并成碰撞段。用于墙面被合并成大块、按包围盒判据失效的模型（如天环广场）。
 */
export function wallSegmentsFromTriangles(
  root: THREE.Object3D,
  opts: { maxSegs?: number; minArea?: number; minLength?: number; mergeDist?: number; minY?: number } = {},
): WallSeg[] {
  const maxSegs = opts.maxSegs ?? 900;
  const minArea = opts.minArea ?? 0.6;
  const minLength = opts.minLength ?? 1.6;
  const mergeDist = opts.mergeDist ?? 0.8;
  const minY = opts.minY ?? 0.4;
  const raw: WallSeg[] = [];
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nrm = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry || raw.length >= maxSegs * 3) return;
    const g = m.geometry as THREE.BufferGeometry;
    const pos = g.getAttribute('position');
    if (!pos) return;
    const idx = g.getIndex();
    const count = idx ? idx.count : pos.count;
    const step = Math.max(3, Math.floor(count / 6000) * 3);   // 大模型抽样，避免卡顿
    for (let i = 0; i + 2 < count; i += step) {
      const ia = idx ? idx.getX(i) : i, ib = idx ? idx.getX(i + 1) : i + 1, ic = idx ? idx.getX(i + 2) : i + 2;
      v[0].fromBufferAttribute(pos, ia).applyMatrix4(m.matrixWorld);
      v[1].fromBufferAttribute(pos, ib).applyMatrix4(m.matrixWorld);
      v[2].fromBufferAttribute(pos, ic).applyMatrix4(m.matrixWorld);
      e1.subVectors(v[1], v[0]); e2.subVectors(v[2], v[0]);
      nrm.crossVectors(e1, e2);
      const area = nrm.length() * 0.5;
      if (area < minArea) continue;
      nrm.normalize();
      if (Math.abs(nrm.y) > 0.45) continue;                    // 只取近垂直面（墙）
      if (Math.min(v[0].y, v[1].y, v[2].y) < minY) continue;
      const minX = Math.min(v[0].x, v[1].x, v[2].x), maxX = Math.max(v[0].x, v[1].x, v[2].x);
      const minZ = Math.min(v[0].z, v[1].z, v[2].z), maxZ = Math.max(v[0].z, v[1].z, v[2].z);
      const dx = maxX - minX, dz = maxZ - minZ;
      if (dx >= dz) { const cz = (minZ + maxZ) / 2; raw.push({ ax: minX, az: cz, bx: maxX, bz: cz }); }
      else { const cx = (minX + maxX) / 2; raw.push({ ax: cx, az: minZ, bx: cx, bz: maxZ }); }
    }
  });
  // 合并同向、同位置的碎段
  const out: WallSeg[] = [];
  const used = new Array(raw.length).fill(false);
  for (let i = 0; i < raw.length; i++) {
    if (used[i]) continue;
    let a = raw[i].ax, b = raw[i].bx, c = raw[i].az, d = raw[i].bz;
    const horizontal = Math.abs(d - c) < Math.abs(b - a);
    for (let j = i + 1; j < raw.length; j++) {
      if (used[j]) continue;
      const r = raw[j];
      const sameOrient = horizontal === (Math.abs(r.bz - r.az) < Math.abs(r.bx - r.ax));
      if (!sameOrient) continue;
      const off = horizontal ? Math.abs((r.az + r.bz) / 2 - (c + d) / 2) : Math.abs((r.ax + r.bx) / 2 - (a + b) / 2);
      if (off > mergeDist) continue;
      if (horizontal) { a = Math.min(a, r.ax); b = Math.max(b, r.bx); }
      else { c = Math.min(c, r.az); d = Math.max(d, r.bz); }
      used[j] = true;
    }
    used[i] = true;
    const len = horizontal ? Math.abs(b - a) : Math.abs(d - c);
    if (len >= minLength) out.push(horizontal ? { ax: a, az: (c + d) / 2, bx: b, bz: (c + d) / 2 } : { ax: (a + b) / 2, az: c, bx: (a + b) / 2, bz: d });
    if (out.length >= maxSegs) break;
  }
  return out;
}
