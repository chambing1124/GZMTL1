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
