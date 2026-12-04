import * as THREE from 'three';

/**
 * 陈家祠 1:1 宗祠地面采样。
 * 场地不是平的（天井 0.2、厅堂台基 0.63、厅内地坪 1.1），所以按 1.5m 网格向下打一条射线并缓存。
 * 从 StationWorld 抽出来，避免主类继续膨胀。
 */
export interface CjcGroundContext {
  /** 宗祠场地中心（x,z） */
  site: THREE.Vector2;
  /** 场地前缘 z */
  plane: number;
  /** 网格采样缓存：key = ix * 1000 + iz */
  cache: Map<number, number>;
  ray: THREE.Raycaster;
  /** 参与采样的宗祠网格 */
  meshes: THREE.Mesh[];
}

const CELL = 1.5;
const NEAR_Y = 2.6;
const RAY_LEN = 2.5;

export function cjcGround(ctx: CjcGroundContext, px: number, pz: number): number | null {
  const sx = ctx.site.x, sz = ctx.site.y;
  if (!Number.isFinite(sx) || !Number.isFinite(sz) || (sx === 0 && sz === 0)) return null;   // 场地未初始化
  if (Math.abs(px - sx) > 32 || pz > ctx.plane + 10 || pz < sz - 44) return null;
  const fx = (px - (sx - 32)) / CELL, fz = (pz - (sz - 44)) / CELL;
  const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
  const a = cjcSample(ctx, ix, iz), b = cjcSample(ctx, ix + 1, iz);
  const c = cjcSample(ctx, ix, iz + 1), d = cjcSample(ctx, ix + 1, iz + 1);
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
}

export function cjcSample(ctx: CjcGroundContext, ix: number, iz: number): number {
  const key = ix * 1000 + iz;
  const hitY = ctx.cache.get(key);
  if (hitY !== undefined) return Number.isNaN(hitY) ? 0.2 : hitY;
  const x = ctx.site.x - 32 + ix * CELL, z = ctx.site.y - 44 + iz * CELL;
  ctx.ray.set(new THREE.Vector3(x, NEAR_Y, z), new THREE.Vector3(0, -1, 0));
  ctx.ray.far = RAY_LEN;
  const hit = ctx.ray.intersectObjects(ctx.meshes, false)[0];
  const y = hit ? hit.point.y : NaN;
  ctx.cache.set(key, y);
  return Number.isNaN(y) ? 0.2 : y;
}
