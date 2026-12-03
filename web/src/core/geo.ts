import * as THREE from 'three';

/**
 * Coordinate conventions (shared with data/tiles, data/content and the Blender exports):
 *   tile / content coords: metres, x = east, y = north, origin = station node
 *   three.js world:        X = east, Y = up, Z = south  (so north = -Z)
 *   heading (content):     compass degrees, 0 = north, 90 = east (clockwise)
 *   yaw (three):           rotation about +Y; yaw 0 looks toward -Z (north)
 * Blender (Z-up, X east, Y north) exported to glTF lands in exactly this frame.
 */
export function tileToWorld(x: number, y: number, h = 0, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(x, h, -y);
}
export function worldToTile(v: THREE.Vector3): { x: number; y: number } {
  return { x: v.x, y: -v.z };
}
export function compassToYaw(deg: number): number {
  return (-deg * Math.PI) / 180;
}
export function yawToCompass(yaw: number): number {
  let d = (-yaw * 180) / Math.PI;
  d %= 360;
  return d < 0 ? d + 360 : d;
}
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent exponential approach. */
export const damp = (a: number, b: number, lambda: number, dt: number) => lerp(a, b, 1 - Math.exp(-lambda * dt));

/** Deterministic hash -> [0,1) for procedural variation. */
export function hash01(...keys: (string | number)[]): number {
  let h = 2166136261 >>> 0;
  const s = keys.join('|');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995) >>> 0;
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** Mulberry32 seeded RNG. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
