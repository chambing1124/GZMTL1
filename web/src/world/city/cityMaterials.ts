import * as THREE from 'three';
import { tuneEnv } from '../dusk';
import { asBillboard } from './cityTrees';

/**
 * Batch material assignment for the Blender district GLBs. Every material is named
 * "<class>_<finish>" by scripts/21_station_districts.py (e.g. glass_glass_teal, road_asphalt_surface,
 * concrete_facade_res, tree_billboard), so one traversal sets each finish from the class table below.
 * Two profiles: 'day' (clear-day street look, sky probe at low strength) and 'dusk' (the CBD sunset
 * HDRI look; values match what the district shipped with before the day profile existed).
 */
export type CityClass = 'glass' | 'concrete' | 'road' | 'water' | 'green' | 'metal' | 'roof' | 'rooftop' | 'sign' | 'tree_close' | 'tree_billboard' | 'tree_bark' | 'other';
export type CityProfile = 'day' | 'dusk';

const CLASS_RE = /^(tree_close|tree_billboard|tree_bark|glass|concrete|road|water|green|metal|rooftop|roof|sign)(?:_|$)/;
export function cityClass(name: string): CityClass {
  return (CLASS_RE.exec(name)?.[1] as CityClass) ?? 'other';
}

interface Finish {
  /** final roughness (a roughness map, if any, multiplies it; see roughMapPane) */
  rough: number;
  metal?: number;
  env: number;
  /** multiplier on the authored base colour */
  gain?: number;
}

/**
 * ===== tuning: clear day =====
 * glass     roughness 0.15-0.25, reflection kept low (env 0.3-0.4) so curtain walls read as tinted
 *           glass under a bright sky instead of mirrors; gain lifts the dark window texture.
 * concrete  0.7-0.85, almost no reflection. asphalt 0.9, none.
 */
export const DAY_FINISH: Record<CityClass, Finish> & { asphalt: Finish; paving: Finish; paint: Finish } = {
  glass: { rough: 0.2, metal: 0.4, env: 0.35, gain: 1.35 },
  concrete: { rough: 0.8, metal: 0, env: 0.12, gain: 0.92 },
  road: { rough: 0.86, metal: 0, env: 0.06 },
  asphalt: { rough: 0.9, metal: 0, env: 0.03, gain: 1.35 },
  paving: { rough: 0.85, metal: 0, env: 0.06, gain: 0.86 },
  paint: { rough: 0.8, metal: 0, env: 0.05 },
  water: { rough: 0.12, metal: 0, env: 0.6 },
  green: { rough: 0.95, metal: 0, env: 0.04 },
  metal: { rough: 0.45, env: 0.35 },
  roof: { rough: 0.85, metal: 0, env: 0.08 },
  rooftop: { rough: 0.65, metal: 0.25, env: 0.25 },
  sign: { rough: 0.6, metal: 0, env: 0.15 },
  tree_close: { rough: 0.9, metal: 0, env: 0.06 },
  tree_billboard: { rough: 0.9, metal: 0, env: 0.05 },
  tree_bark: { rough: 0.92, metal: 0, env: 0.05 },
  other: { rough: 0.8, metal: 0, env: 0.15 },
};
/** dusk: authored roughness / metalness, per-class reflection of the sunset HDRI */
const DUSK_ENV: Partial<Record<CityClass, number>> = { glass: 1.05, water: 0.65, metal: 0.75 };
/** pane value of the facade roughness maps: base = target / pane keeps the panes at the target */
const ROUGH_MAP_PANE = 0.1;

interface Base {
  rough: number;
  metal: number;
  env: number;
  color: THREE.Color;
}
const bases = new WeakMap<THREE.MeshStandardMaterial, Base>();

/** One-time per material: class tag, card-tree setup. Call on scene-local clones only. */
export function prepareCityMaterial(m: THREE.MeshStandardMaterial) {
  const cls = (m.userData.cityClass as CityClass) ?? cityClass(m.name);
  m.userData.cityClass = cls;
  if (cls === 'tree_billboard') {
    m.alphaTest = 0.5;
    m.transparent = false;
    m.side = THREE.DoubleSide;
    asBillboard(m, true);
  }
  if (cls === 'tree_close') m.vertexColors = true;
  return m;
}

/** Apply a lighting profile to every tagged material under root (idempotent; safe to switch back and forth). */
export function applyCityProfile(root: THREE.Object3D, profile: CityProfile) {
  const seen = new Set<THREE.Material>();
  root.traverse((o) => {
    const mm = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (!mm) return;
    for (const x of Array.isArray(mm) ? mm : [mm]) {
      const m = x as THREE.MeshStandardMaterial;
      if (seen.has(m) || !m.isMeshStandardMaterial || !m.userData.cityClass || m.userData.pbrFixed) continue;
      seen.add(m);
      let b = bases.get(m);
      if (!b) bases.set(m, (b = { rough: m.roughness, metal: m.metalness, env: m.envMapIntensity, color: m.color.clone() }));
      const cls = m.userData.cityClass as CityClass;
      if (profile === 'dusk') {
        m.roughness = b.rough;
        m.metalness = b.metal;
        m.color.copy(b.color);
        tuneEnv(m, m.userData.regional ? b.env : DUSK_ENV[cls] ?? 0.28);
        continue;
      }
      const sub = cls === 'road' ? (/asphalt/.test(m.name) ? 'asphalt' : /paint/.test(m.name) ? 'paint' : /paving/.test(m.name) ? 'paving' : 'road') : cls;
      const f = DAY_FINISH[sub as keyof typeof DAY_FINISH];
      // glass roughness maps hold the pane value (~0.1): scale so the panes land on the target; masonry maps sit near 1
      m.roughness = m.roughnessMap && cls === 'glass' ? f.rough / ROUGH_MAP_PANE : f.rough;
      m.metalness = f.metal ?? b.metal;
      if (!m.userData.pbrAlbedo) m.color.copy(b.color).multiplyScalar((m.userData.dayGain as number | undefined) ?? f.gain ?? 1);
      tuneEnv(m, f.env);
    }
  });
}
