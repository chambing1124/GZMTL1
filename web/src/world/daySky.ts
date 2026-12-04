import * as THREE from 'three';
import { Sky as SkyMesh } from 'three/addons/objects/Sky.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { assetUrl } from '../core/Assets';
import type { Look } from '../core/Engine';
import { sunDirection } from './sky';

/**
 * Clear-day street look for ordinary districts (the CBD keeps the dusk HDRI rig in sky.ts / dusk.ts).
 * Light comes only from AmbientLight + a warm DirectionalLight. The procedural three.js Sky is the
 * visible backdrop and, prefiltered once, a weak reflection probe for glass (never the key light).
 * FogExp2 uses the sky's own horizon colour so distant blocks dissolve into the air.
 *
 * ===== tuning =====
 * sun            compass heading / elevation in degrees. 52 deg high from the south-west: short,
 *                readable shadows, lit and shaded facades on every street axis.
 * sunIntensity   2.0-2.8 (ACES at exposure 1.0). Higher bleaches pale render.
 * ambient        flat fill; 0.6-1.0. Below 0.5 shade goes grey-black, above 1.1 the frame flattens.
 * fogDensity     FogExp2 density per metre: half-fog distance = 0.83 / density
 *                (0.0006 -> ~1.4 km). Street level (< 150 m) stays above 98 % clear.
 * shadowRange    half-size of the shadow camera in metres around the player.
 * shadowRadius   PCF blur in texels: 2 crisp, 4 soft. 3 keeps edges clean without aliasing.
 * env            glass reflection strength of the sky probe (kept low: no blown-out curtain walls).
 */
export const GTA_DAY = {
  sun: { heading: 222, elevation: 52 },
  sunColor: 0xffe7c4,
  sunIntensity: 2.3,
  ambientColor: 0xc4d6ec,
  ambient: 0.98,
  /** gain: the stock Sky shader is calibrated for exposure ~0.5; scaled down so ACES at 1.0 keeps it blue */
  sky: { turbidity: 5.2, rayleigh: 1.1, mieCoefficient: 0.004, mieDirectionalG: 0.78, gain: 0.42 },
  /** fog colour = sky colour just above the horizon (measured from the Sky shader with these settings) */
  fog: 0xc9d6df,
  fogDensity: 0.0016,
  shadowRange: 85,
  shadowRadius: 3,
  shadowIntensity: 0.74,
  env: 0.35,
  exposure: 1.06,
  /** bloom: threshold in linear luminance. 2.4 = sun glints on glass and chrome only. */
  bloom: { strength: 0.16, radius: 0.3, threshold: 2.8 },
  grade: { saturation: 1.1, contrast: 1.06, vignette: 0.1, tint: [1.0, 1.0, 1.0] as [number, number, number] },
};

function skyGain(m: THREE.ShaderMaterial) {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('gl_FragColor = vec4( texColor, 1.0 );', `gl_FragColor = vec4( texColor * ${GTA_DAY.sky.gain.toFixed(3)}, 1.0 );`);
  };
  m.customProgramCacheKey = () => 'gzl1-day-sky';
}

export const GTA_LOOK: Look = { toneMapping: THREE.ACESFilmicToneMapping, exposure: GTA_DAY.exposure, bloom: GTA_DAY.bloom };

/** CC0 Poly Haven sky used as the day IBL (reflections only; the dome remains the visible sky). */
const DAY_HDR = '/env/kloofendal_48d_partly_cloudy_2k.hdr';
let dayEnv: THREE.Texture | null = null;
let dayLoading: Promise<THREE.Texture> | null = null;

export function loadDayEnv(renderer: THREE.WebGLRenderer): Promise<THREE.Texture> {
  if (dayEnv) return Promise.resolve(dayEnv);
  if (dayLoading) return dayLoading;
  dayLoading = new Promise<THREE.Texture>((resolve, reject) => {
    new HDRLoader().setDataType(THREE.HalfFloatType).load(
      assetUrl(DAY_HDR),
      (hdr) => {
        const pmrem = new THREE.PMREMGenerator(renderer);
        dayEnv = pmrem.fromEquirectangular(hdr).texture;
        (dayEnv.userData as { shared?: boolean }).shared = true;
        pmrem.dispose();
        hdr.dispose();
        resolve(dayEnv);
      },
      undefined,
      (e) => {
        dayLoading = null;
        reject(e);
      },
    );
  });
  return dayLoading;
}

/** Same surface as sky.ts's Sky (follow / dispose / envMap), so CityScene can swap rigs. */
export class DaySky {
  readonly sun: THREE.DirectionalLight;
  readonly ambient: THREE.AmbientLight;
  readonly dome: SkyMesh;
  envMap: THREE.Texture | null = null;
  private target = new THREE.Object3D();
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private dir: THREE.Vector3;
  private dist = 260;

  constructor(shadowMapSize = 1024, densityScale = 1) {
    const o = GTA_DAY;
    this.dir = sunDirection(o.sun.heading, o.sun.elevation);
    this.dome = new SkyMesh();
    this.dome.name = 'sky';
    this.dome.scale.setScalar(1500); // vertex shader pins it to the far plane; it only has to fit inside camera.far
    this.dome.frustumCulled = false;
    const u = (this.dome.material as THREE.ShaderMaterial).uniforms;
    u.turbidity.value = o.sky.turbidity;
    u.rayleigh.value = o.sky.rayleigh;
    u.mieCoefficient.value = o.sky.mieCoefficient;
    u.mieDirectionalG.value = o.sky.mieDirectionalG;
    u.sunPosition.value.copy(this.dir);
    u.cloudCoverage.value = 0.55; // broken cloud deck, closer to the hazy reference
    skyGain(this.dome.material as THREE.ShaderMaterial);
    this.ambient = new THREE.AmbientLight(o.ambientColor, o.ambient);
    this.sun = new THREE.DirectionalLight(o.sunColor, o.sunIntensity);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    const cam = this.sun.shadow.camera as THREE.OrthographicCamera;
    cam.left = cam.bottom = -o.shadowRange;
    cam.right = cam.top = o.shadowRange;
    cam.near = 1;
    cam.far = this.dist + 260;
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.radius = o.shadowRadius;
    this.sun.shadow.intensity = o.shadowIntensity;
    this.sun.target = this.target;
    this.fogDensity = o.fogDensity * densityScale;
  }
  private fogDensity: number;

  addTo(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    scene.add(this.dome, this.ambient, this.sun, this.target);
    scene.fog = new THREE.FogExp2(GTA_DAY.fog, this.fogDensity);
    scene.background = new THREE.Color(GTA_DAY.fog);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = new THREE.Scene();
    const probe = new SkyMesh();
    probe.scale.setScalar(1000);
    (probe.material as THREE.ShaderMaterial).uniforms = THREE.UniformsUtils.clone((this.dome.material as THREE.ShaderMaterial).uniforms);
    skyGain(probe.material as THREE.ShaderMaterial);
    env.add(probe);
    this.envTarget = pmrem.fromScene(env, 0.02, 1, 2000);
    this.envMap = this.envTarget.texture;
    (this.envMap.userData as { shared?: boolean }).shared = true;
    probe.geometry.dispose();
    (probe.material as THREE.Material).dispose();
    pmrem.dispose();
  }

  /** Shadow frustum follows the player, snapped to shadow texels so edges do not crawl. */
  follow(p: THREE.Vector3) {
    const cam = this.sun.shadow.camera as THREE.OrthographicCamera;
    const texel = (cam.right - cam.left) / this.sun.shadow.mapSize.x;
    const x = Math.round(p.x / texel) * texel, z = Math.round(p.z / texel) * texel;
    this.target.position.set(x, 0, z);
    this.sun.position.set(x, 0, z).addScaledVector(this.dir, this.dist);
    this.dome.position.set(p.x, 0, p.z);
  }

  dispose() {
    this.envTarget?.dispose();
    for (const o of [this.dome, this.ambient, this.sun, this.target]) o.removeFromParent();
    this.dome.geometry.dispose();
    (this.dome.material as THREE.Material).dispose();
    this.sun.shadow.map?.dispose();
  }
}
