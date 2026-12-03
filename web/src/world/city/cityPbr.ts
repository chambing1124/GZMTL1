import * as THREE from 'three';
import type { Assets } from '../../core/Assets';
import { cityClass, type CityClass } from './cityMaterials';

/**
 * 2K PBR detail for the OSM district meshes (CC0 Poly Haven sets).
 * The district GLBs carry only a handful of texture maps; most materials are flat colours, which
 * read as paper boxes. These maps add albedo / normal / roughness detail per class while keeping
 * the existing window maps on facades. Textures are shared between all districts and materials,
 * so the cost is network + VRAM once, not per tile.
 */

const TEX = '/assets/textures/pbr/';
const BASE = 1 / 2.0; // metres per UV unit before the texture repeat

interface Set {
  map: THREE.Texture;
  normal: THREE.Texture;
  rough: THREE.Texture;
  repeat: [number, number];
}

export interface CityPbr {
  concrete: Set;
  brick: Set;
  asphalt: Set;
  glassNormal: THREE.Texture;
}

function tex(assets: Assets, name: string, srgb: boolean, repeat: [number, number]) {
  return assets.texture(TEX + name, { srgb, repeat });
}

/** subtle ripple normal for glass: the cheap alternative to a 2K glass normal map */
function glassNormalTexture() {
  const n = 128;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = x / n, v = y / n;
      const dx = Math.sin(u * Math.PI * 8 + Math.cos(v * 9) * 1.4) * 0.5;
      const dy = Math.cos(v * Math.PI * 7 + Math.sin(u * 11) * 1.2) * 0.5;
      const i = (y * n + x) * 4;
      data[i] = 128 + dx * 18;
      data[i + 1] = 128 + dy * 18;
      data[i + 2] = 255;
      data[i + 3] = 255;
    }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  t.userData.shared = true;
  return t;
}

export async function loadCityPbr(assets: Assets): Promise<CityPbr> {
  const [cMap, cNor, cRough, bMap, bNor, bRough, aMap, aNor, aRough] = await Promise.all([
    tex(assets, 'concrete_wall_006_diffuse_2k.webp', true, [2.4, 2.4]),
    tex(assets, 'concrete_wall_006_nor_gl_2k.webp', false, [2.4, 2.4]),
    tex(assets, 'concrete_wall_006_rough_2k.webp', false, [2.4, 2.4]),
    tex(assets, 'brick_wall_04_diffuse_2k.webp', true, [3.2, 3.2]),
    tex(assets, 'brick_wall_04_nor_gl_2k.webp', false, [3.2, 3.2]),
    tex(assets, 'brick_wall_04_rough_2k.webp', false, [3.2, 3.2]),
    tex(assets, 'asphalt_02_diffuse_2k.webp', true, [9, 9]),
    tex(assets, 'asphalt_02_nor_gl_2k.webp', false, [9, 9]),
    tex(assets, 'asphalt_02_rough_2k.webp', false, [9, 9]),
  ]);
  const set = (map: THREE.Texture, normal: THREE.Texture, rough: THREE.Texture, repeat: [number, number]): Set => ({
    map, normal, rough, repeat,
  });
  return {
    concrete: set(cMap, cNor, cRough, [2.4, 2.4]),
    brick: set(bMap, bNor, bRough, [3.2, 3.2]),
    asphalt: set(aMap, aNor, aRough, [9, 9]),
    glassNormal: glassNormalTexture(),
  };
}

export function applyCityPbr(root: THREE.Object3D, pbr: CityPbr) {
  const glassCache = new Map<string, THREE.MeshPhysicalMaterial>();
  const seen = new Set<THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mm = mesh.material as THREE.Material | THREE.Material[];
    const mats = Array.isArray(mm) ? mm : [mm];
    const next = mats.map((mat) => {
      if (!(mat as THREE.MeshStandardMaterial).isMeshStandardMaterial || seen.has(mat)) return mat;
      seen.add(mat);
      const m = mat as THREE.MeshStandardMaterial;
      const cls = (m.userData.cityClass as CityClass) ?? cityClass(m.name);

      if (cls === 'glass' || /^glass/.test(m.name)) {
        const key = m.name || 'glass';
        let gm = glassCache.get(key);
        if (!gm) {
          gm = new THREE.MeshPhysicalMaterial({
            color: new THREE.Color(0x8fb6c5).lerp(m.color, 0.25),
            metalness: 0.28,
            roughness: 0.14,
            envMapIntensity: 1.15,
            normalMap: pbr.glassNormal,
            normalScale: new THREE.Vector2(0.18, 0.18),
            clearcoat: 0.8,
            clearcoatRoughness: 0.06,
            ior: 1.5,
            reflectivity: 0.8,
          });
          gm.name = m.name;
          gm.userData = { ...m.userData, cityClass: 'glass', pbrFixed: true };
          glassCache.set(key, gm);
        }
        return gm;
      }

      const useBrick = cls === 'concrete' && /brick/i.test(m.name);
      const set = useBrick ? pbr.brick : cls === 'concrete' ? pbr.concrete : cls === 'road' && /asphalt/i.test(m.name) ? pbr.asphalt : null;
      if (set) {
        if (!m.map && !(m.userData as { keepAlbedo?: boolean }).keepAlbedo) {
          m.map = set.map;
          m.color.setRGB(1, 1, 1);
          m.userData.pbrAlbedo = true;
        }
        if (!m.normalMap) {
          m.normalMap = set.normal;
          m.normalScale.set(0.55, 0.55);
        }
        if (!m.roughnessMap) m.roughnessMap = set.rough;
        m.roughness = 1.0;
        m.needsUpdate = true;
      } else if (cls === 'metal') {
        m.metalness = Math.max(m.metalness, 0.75);
        m.roughness = Math.min(m.roughness, 0.42);
        m.needsUpdate = true;
      }
      return m;
    });
    if (next.some((m, i) => m !== mats[i])) mesh.material = Array.isArray(mm) ? next : next[0];
  });
}
