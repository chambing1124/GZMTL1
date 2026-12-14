import * as THREE from 'three';

/**
 * 全项目统一的材质规范（写实向 PBR，不做卡通渲染）。
 *
 * 目前资产来自多条产线：OSM 方盒、GLB 地标、程序化建筑、低模角色，参数尺度差异很大。
 * 这里不做"再加一层滤镜"，只把**极端参数**收敛到同一区间：
 *  - 环境反射强度统一（不同资产默认 0/1/1.2 混杂会让同一光照下明暗不一致）
 *  - 非透明表面 roughness 不低于 0.35（否则像塑料玩具）
 *  - metalness 不高于 0.62（金属质感交给贴图与光照，而不是参数拉满）
 *  - 自发光强度封顶（避免个别资产在黄昏逆光下发白）
 */
export const STYLE = {
  envMapIntensity: 0.85,
  roughnessMin: 0.35,
  metalnessMax: 0.62,
  emissiveMax: 2.2,
} as const;

/** 光照/大气常量：所有场景共用一套曝光与雾，禁止逐站调色补偿 */
export const LIGHT = {
  exposure: 1.0,
  sunIntensity: 2.35,
  hemiIntensity: 0.55,
  fogNear: 90,
  fogFar: 520,
  ambientFloor: 0.22,
} as const;

/** 站厅/室内：把纯白无贴图的墙面收敛到中性灰，避免整片「白炽灯」观感 */
export function softenHall(root: THREE.Object3D): number {
  let n = 0;
  const seen = new Set<THREE.Material>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const list = Array.isArray(m.material) ? m.material : [m.material];
    for (const raw of list) {
      const mat = raw as THREE.MeshStandardMaterial;
      if (!mat || seen.has(mat) || mat.map) continue;
      seen.add(mat);
      const c = mat.color;
      if (!c) continue;
      const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
      if (lum > 0.72) {
        c.setHex(0xc9cfd3);
        mat.roughness = Math.max(mat.roughness ?? 0.9, 0.9);
        mat.metalness = Math.min(mat.metalness ?? 0, 0.05);
        mat.needsUpdate = true;
        n++;
      }
    }
  });
  return n;
}
export interface StyleReport {
  materials: number;
  envFixed: number;
  roughFixed: number;
  metalFixed: number;
  emissiveFixed: number;
}

/** 收敛材质参数；不改变色相与贴图，只夹紧极端值。返回统计，便于在控制台核对。 */
export function applyStyle(root: THREE.Object3D): StyleReport {
  const seen = new Set<THREE.Material>();
  const rep: StyleReport = { materials: 0, envFixed: 0, roughFixed: 0, metalFixed: 0, emissiveFixed: 0 };
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const list = Array.isArray(m.material) ? m.material : [m.material];
    for (const raw of list) {
      const mat = raw as THREE.MeshStandardMaterial;
      if (!mat || seen.has(mat)) continue;
      seen.add(mat);
      rep.materials++;
      if (!mat.isMeshStandardMaterial || mat.userData.metroInterior) continue;
      const glass = mat.userData.cityClass === 'glass';
      const transparent = glass || mat.transparent || (mat.opacity !== undefined && mat.opacity < 1);
      if (mat.envMapIntensity !== STYLE.envMapIntensity && !transparent) {
        mat.envMapIntensity = STYLE.envMapIntensity;
        rep.envFixed++;
      }
      if (!transparent && typeof mat.roughness === 'number' && mat.roughness < STYLE.roughnessMin) {
        mat.roughness = STYLE.roughnessMin;
        rep.roughFixed++;
      }
      if (!transparent && typeof mat.metalness === 'number' && mat.metalness > STYLE.metalnessMax) {
        mat.metalness = STYLE.metalnessMax;
        rep.metalFixed++;
      }
      if (typeof mat.emissiveIntensity === 'number' && mat.emissiveIntensity > STYLE.emissiveMax) {
        mat.emissiveIntensity = STYLE.emissiveMax;
        rep.emissiveFixed++;
      }
      mat.needsUpdate = true;
    }
  });
  return rep;
}
