import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { assetUrl } from '../core/Assets';
import type { Look } from '../core/Engine';
import { DUSK_SUN, sunDirection } from './sky';

/**
 * Dusk look for the outdoor city: a shared 1K CC0 sunset HDRI (Poly Haven "qwantani_dusk_2_puresky")
 * as the reflection / ambient environment, one shared material per surface class, ACES Filmic and a
 * faint highlight bloom. Scenes opt in on enter and fall back to DEFAULT_LOOK on leave, so tunnels,
 * underground platforms and interiors keep their own lighting untouched.
 */

export const DUSK_HDR = '/env/qwantani_dusk_2_puresky_1k.hdr';

/**
 * ===== tuning =====
 * exposure       ACES Filmic exposure. 0.9 keeps the pale pink horizon off the shoulder;
 *                1.0 brighter street, 0.75-0.8 moodier, towards blue hour.
 * bloom          threshold: linear scene luminance before exposure. Sunlit plaster sits ~0.7-0.9 and
 *                glass glints / the sun disc / water sparkle 2-50, so 1.6 lets only those glow
 *                (1.2 = sunlit glass faces glow too, 2.5 = sun and glints only).
 *                strength: 0.1 faint, 0.18 "slight glow", 0.3 obvious, above ~0.4 the frame hazes.
 *                radius: 0 tight rim .. 1 wide halo.
 * env            envMapIntensity per surface class (how strongly it catches the sky).
 * rough          base roughness per class (multiplied by the facade roughness maps).
 */
export const DUSK = {
  exposure: 0.9,
  bloom: { strength: 0.18, radius: 0.3, threshold: 1.6 },
  /** low contrast, neutral saturation, slight warm tint so the lavender zenith leans pink-orange */
  grade: { saturation: 1.0, contrast: 1.02, vignette: 0.12, tint: [1.02, 1.0, 0.98] as [number, number, number] },
  env: { glass: 1.3, concrete: 0.35, roof: 0.2, ground: 0.2, vegetation: 0.15, water: 0.55, other: 0.7, platform: 0.5 },
  // glass is multiplied by its roughness map (panes ~0.1, mullions ~0.35): 0.6 -> panes 0.06, crisp but not a perfect mirror
  rough: { glass: 0.6, concrete: 0.9, ground: 0.92, vegetation: 0.95, water: 0.14 },
  /** water ripple: normal bend strength (0.05 glassy .. 0.15 choppy) and wavelength scale (higher = smaller waves) */
  ripple: { strength: 0.1, scale: 0.16 },
  /** glass metalness: 0.65 = mostly mirror; the facade texture's blue-grey sets the reflection tint */
  glassMetal: 0.65,
  /**
   * The glass facade texture is dark (panes ~0.10 linear), which as a metal F0 would make a black
   * mirror. A linear colour gain above 1 lifts panes to ~0.28 reflectance and keeps the mullion grid.
   */
  glassGain: 2.8,
  /** plaster tints pulled this far toward white, so warm light on pale walls reads clean instead of brown */
  wallWhiten: 0.35,
  /**
   * The "puresky" HDRI fills the lower hemisphere with bright pink haze, which lit every downward
   * face (canopy soffits, tree undersides) like a light box. Below the horizon it is replaced by a
   * dim warm ground bounce: sky colour times this factor, blended in over ~5 deg.
   */
  groundBounce: [0.22, 0.2, 0.19] as [number, number, number],
  /**
   * Soft clamp on the HDRI's sun for reflections (linear luminance knee + compression above it).
   * A mirror-smooth curtain wall facing the sun otherwise returns the full sun (5.4) and the bloom
   * spreads over a whole block; this keeps a glint (~3) without the blow-out.
   */
  sunKnee: 2.5,
  sunCompress: 0.25,
};

/** Shared curtain-wall settings for any MeshStandardMaterial carrying the glass facade map. */
export function asCurtainWall<M extends THREE.MeshStandardMaterial>(m: M): M {
  // without the roughness map (panes ~0.1) the base value is the final roughness: use the pane value
  m.roughness = m.roughnessMap ? DUSK.rough.glass : DUSK.rough.glass * 0.1;
  m.metalness = DUSK.glassMetal;
  // the gain only makes sense on top of the dark facade texture; without it, a plain blue-grey glass
  if (m.map) m.color.setRGB(DUSK.glassGain, DUSK.glassGain, DUSK.glassGain);
  else m.color.setRGB(0.24, 0.29, 0.34);
  return tuneEnv(m, DUSK.env.glass);
}

export const DUSK_LOOK: Look = { toneMapping: THREE.ACESFilmicToneMapping, exposure: DUSK.exposure, bloom: DUSK.bloom };

/**
 * Tall towers read as curtain wall. OSM "glass" style is always glass; anything at or above this
 * height too (Guangzhou residential towers included). Raise to 90, or to Infinity to keep only
 * the OSM glass style, if residential blocks should stay tiled.
 */
export const TOWER_HEIGHT = 45;
export function isTower(style: string, height: number): boolean {
  return style === 'glass' || height >= TOWER_HEIGHT;
}

let envTex: THREE.Texture | null = null;
let loading: Promise<THREE.Texture> | null = null;
const watched = new WeakSet<THREE.WebGLRenderer>();

/** Load the dusk HDRI once (1.1 MB) and prefilter it into a PMREM shared by every outdoor scene. */
export function loadDuskEnv(renderer: THREE.WebGLRenderer): Promise<THREE.Texture> {
  if (envTex) return Promise.resolve(envTex);
  if (loading) return loading;
  if (!watched.has(renderer)) {
    watched.add(renderer);
    // a PMREM is a render target: it is not re-uploaded after a context restore, so rebuild on next use
    renderer.domElement.addEventListener('webglcontextlost', () => {
      envTex = null;
      loading = null;
    });
  }
  loading = new Promise<THREE.Texture>((resolve, reject) => {
    new HDRLoader().setDataType(THREE.HalfFloatType).load(
      assetUrl(DUSK_HDR),
      (hdr) => {
        prepareHdr(hdr);
        const pmrem = new THREE.PMREMGenerator(renderer);
        envTex = pmrem.fromEquirectangular(hdr).texture;
        (envTex.userData as { shared?: boolean }).shared = true; // never freed by disposeObject
        pmrem.dispose();
        hdr.dispose();
        resolve(envTex);
      },
      undefined,
      (e) => {
        loading = null;
        reject(e);
      },
    );
  });
  return loading;
}

/**
 * Once per session, on the half-float equirect before prefiltering (~15 ms):
 *  1. rotate it about the vertical so its sun (brightest pixel) sits on DUSK_SUN's heading, matching
 *     the sky-dome disc and the shadow direction (a column roll is an exact Y rotation);
 *  2. soft-clamp the sun so mirror reflections keep a glint without blowing out (DUSK.sunKnee);
 *  3. replace the lower hemisphere with a dim warm ground bounce (DUSK.groundBounce).
 */
function prepareHdr(tex: THREE.DataTexture) {
  const { width: w, height: h, data } = tex.image as unknown as { width: number; height: number; data: Uint16Array };
  if (!(data instanceof Uint16Array)) return;
  const { fromHalfFloat, toHalfFloat } = THREE.DataUtils;
  const hz = h / 2; // equirect rows run top (zenith) to bottom (nadir)
  // 1. sun column -> target column (three.js equirect: u = atan2(z, x) / 2pi + 0.5)
  let best = -1, sunCol = 0;
  for (let y = 0; y < hz; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const l = fromHalfFloat(data[i]) * 0.2126 + fromHalfFloat(data[i + 1]) * 0.7152 + fromHalfFloat(data[i + 2]) * 0.0722;
      if (l > best) (best = l), (sunCol = x);
    }
  const d = sunDirection(DUSK_SUN.heading, 0);
  const target = (Math.atan2(d.z, d.x) / (2 * Math.PI) + 0.5) * w - 0.5;
  const shift = (((Math.round(target - sunCol) % w) + w) % w);
  if (shift) {
    const src = data.slice();
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const a = (y * w + x) * 4, b = (y * w + ((x + shift) % w)) * 4;
        data[b] = src[a];
        data[b + 1] = src[a + 1];
        data[b + 2] = src[a + 2];
        data[b + 3] = src[a + 3];
      }
  }
  // 2. soft-clamp the sun in the upper hemisphere (see DUSK.sunKnee)
  for (let y = 0; y < hz; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r = fromHalfFloat(data[i]), gg = fromHalfFloat(data[i + 1]), b = fromHalfFloat(data[i + 2]);
      const l = r * 0.2126 + gg * 0.7152 + b * 0.0722;
      if (l <= DUSK.sunKnee) continue;
      const k = (DUSK.sunKnee + (l - DUSK.sunKnee) * DUSK.sunCompress) / l;
      data[i] = toHalfFloat(r * k);
      data[i + 1] = toHalfFloat(gg * k);
      data[i + 2] = toHalfFloat(b * k);
    }
  // 3. ground bounce below the horizon, blended in over ~5 deg
  const g = DUSK.groundBounce;
  for (let y = Math.floor(hz); y < h; y++) {
    const k = Math.min(1, (y + 0.5 - hz) / (h * 0.028));
    const f = [1 - k + k * g[0], 1 - k + k * g[1], 1 - k + k * g[2]];
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) data[i + c] = toHalfFloat(fromHalfFloat(data[i + c]) * f[c]);
    }
  }
  tex.needsUpdate = true;
}

/**
 * Mark a material as tuned for the dusk environment. three.js overrides envMapIntensity with
 * scene.environmentIntensity unless material.envMap is set, so tuned materials get the env map
 * bound directly (see bindDuskEnv) and keep their own intensity.
 */
export function tuneEnv<M extends THREE.MeshStandardMaterial>(m: M, intensity: number): M {
  m.envMapIntensity = intensity;
  m.userData.duskEnv = true;
  return m;
}

/** Bind the dusk environment to every tuned material under root. Untuned ones keep using scene.environment. */
export function bindDuskEnv(root: THREE.Object3D, env: THREE.Texture) {
  root.traverse((o) => {
    const mm = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (!mm) return;
    for (const m of Array.isArray(mm) ? mm : [mm]) {
      const s = m as THREE.MeshStandardMaterial;
      if (s.isMeshStandardMaterial && s.userData.duskEnv && s.envMap !== env) {
        s.envMap = env;
        s.needsUpdate = true;
      }
    }
  });
}

/** one clock for every water surface: tickWater() is a single assignment, no scene traversal */
const waterTime = { value: 0 };
export function tickWater(t: number) {
  waterTime.value = t;
}

/**
 * Fresnel water: dark blue-grey body seen from above, mirroring the dusk sky at grazing angles
 * (the standard GGX/Schlick term does the Fresnel; roughness is kept low so the reflection stays
 * crisp), with a slow two-octave ripple bent into the normal in world space.
 */
export function makeWaterMaterial(): THREE.MeshStandardMaterial {
  const m = tuneEnv(new THREE.MeshStandardMaterial({ color: 0x26343c, roughness: DUSK.rough.water, metalness: 0 }), DUSK.env.water);
  m.name = 'dusk_water';
  // 1.8 cm above the ground is below depth precision past ~100 m: bias it forward like the footways
  m.polygonOffset = true;
  m.polygonOffsetFactor = -1;
  m.polygonOffsetUnits = -1;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWaterTime = waterTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWaterPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWaterPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uWaterTime;\nvarying vec3 vWaterPos;')
      .replace(
        '#include <normal_fragment_begin>',
        /* glsl */ `#include <normal_fragment_begin>
        {
          vec2 p = vWaterPos.xz * ${DUSK.ripple.scale.toFixed(3)};
          float t = uWaterTime;
          // two crossing swell directions + a finer octave: soft, slow, no visible tiling
          vec2 g = vec2(cos(p.x * 1.0 + p.y * 0.35 + t * 0.55), cos(p.y * 1.1 - p.x * 0.4 - t * 0.45));
          g += 0.45 * vec2(cos(p.x * 2.7 - p.y * 1.3 + t * 1.1), cos(p.y * 2.3 + p.x * 1.6 + t * 0.9));
          vec3 bend = (viewMatrix * vec4(g.x, 0.0, g.y, 0.0)).xyz;
          normal = normalize(normal + bend * ${DUSK.ripple.strength.toFixed(3)});
        }`,
      );
  };
  m.customProgramCacheKey = () => 'dusk_water';
  return m;
}
