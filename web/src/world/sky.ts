import * as THREE from 'three';

export interface SkyOptions {
  zenith: number;
  horizon: number;
  /** below-horizon dome colour (only seen past the edge of the ground) */
  ground: number;
  sunDir: THREE.Vector3; // towards the sun
  sunColor: number;
  sunIntensity: number;
  /** hemisphere fill: sky / ground bounce colours, so shadows never go dead black */
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  /**
   * Distance fog (THREE.Fog, smoothstep between near and far, in metres from the camera): clear up close,
   * thin aerial haze in the distance. Colour = horizon so far geometry melts into the sky.
   */
  fogNear: number;
  fogFar: number;
  haze: number; // 0..1 sun glow strength
  /** 0..1 thin cloud cover */
  clouds: number;
  envIntensity: number;
}

/**
 * Clear subtropical day: deep blue zenith, pale hazy horizon, warm-white sun with a soft halo, wisps of cloud.
 * Semi-realistic game look: saturated but not neon, soft fill so shade keeps colour.
 */
export const CLEAR_DAY: SkyOptions = {
  zenith: 0x2f6fc6,
  horizon: 0xc4d8ea,
  ground: 0x9a968c,
  sunDir: new THREE.Vector3(-0.55, 0.62, 0.42).normalize(),
  sunColor: 0xfff0db,
  sunIntensity: 3.1,
  hemiSky: 0xdde2e6,
  hemiGround: 0xa08f74,
  hemiIntensity: 1.25,
  fogNear: 150,
  fogFar: 900,
  haze: 0.6,
  clouds: 0.55,
  envIntensity: 0.65,
};

/**
 * Dusk sun: low in the west-south-west (Guangzhou sunsets in late autumn sit near 245-255 deg).
 * 20 deg elevation rather than the HDRI's 12 deg keeps shadows readable and stable; the HDRI is
 * rotated at load so its sun sits on this same compass heading (see dusk.ts).
 */
export const DUSK_SUN = { heading: 255, elevation: 20 };

/** compass heading (0 = north, 90 = east) + elevation -> world direction towards the sun (north = -Z) */
export function sunDirection(headingDeg: number, elevationDeg: number) {
  const h = THREE.MathUtils.degToRad(headingDeg), e = THREE.MathUtils.degToRad(elevationDeg);
  return new THREE.Vector3(Math.sin(h) * Math.cos(e), Math.sin(e), -Math.cos(h) * Math.cos(e));
}

/**
 * Pale pink-orange dusk, matched to the Poly Haven "qwantani_dusk_2_puresky" HDRI so the sky dome
 * and the reflections read as the same sky: low sun (12 deg), lavender zenith, warm horizon,
 * thin cloud, light distance haze. Low saturation on purpose.
 */
export const DUSK_SKY: SkyOptions = {
  zenith: 0x8a97c4,
  horizon: 0xf0c9c2,
  ground: 0x8a6e68,
  sunDir: sunDirection(DUSK_SUN.heading, DUSK_SUN.elevation),
  sunColor: 0xffd2b8,
  sunIntensity: 2.6,
  // cool lavender fill from the open sky: shaded faces read blue-violet against peach sunlit faces
  hemiSky: 0xc8cae6,
  hemiGround: 0xa48a7c,
  hemiIntensity: 1.2,
  fogNear: 260,
  fogFar: 1400,
  haze: 0.85,
  clouds: 0.3,
  envIntensity: 1.0,
};

/** Oblique warm daylight and cool fill keep stone reveals legible in the street canyons. */
export const CITY_DUSK = { zenith: 0x6586ae, horizon: 0xb8cbd1, sunColor: 0xffe0b9, hemiSky: 0xc7d7dd, hemiGround: 0x889085, sunIntensity: 2.85, hemiIntensity: 1.1, fogNear: 320, haze: .48 };

/** Gradient sky dome with sun halo and procedural thin clouds + sun + hemisphere fill + distance fog + PMREM environment. */
export class Sky {
  readonly dome: THREE.Mesh;
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  envMap: THREE.Texture | null = null;
  private environmentTarget: THREE.WebGLRenderTarget | null=null;
  private target = new THREE.Object3D();
  /** distance of the shadow camera from the player along the sun direction: further for a low sun so long shadows are not clipped */
  private sunDist: number;

  constructor(
    readonly opts: SkyOptions = CLEAR_DAY,
    shadowMapSize = 1024,
  ) {
    const u = {
      uZenith: { value: new THREE.Color(opts.zenith) },
      uHorizon: { value: new THREE.Color(opts.horizon) },
      uGround: { value: new THREE.Color(opts.ground) },
      uSun: { value: opts.sunDir.clone() },
      uSunCol: { value: new THREE.Color(opts.sunColor) },
      uHaze: { value: opts.haze },
      uClouds: { value: opts.clouds },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: u,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * p;
          gl_Position.z = gl_Position.w; // at far plane
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith, uHorizon, uGround, uSun, uSunCol;
        uniform float uHaze, uClouds;
        varying vec3 vDir;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 w = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), w.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), w.x), w.y);
        }
        float fbm(vec2 p) {
          float a = 0.5, s = 0.0;
          for (int k = 0; k < 5; k++) { s += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
          return s;
        }
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          // blue gradient: pale near the horizon, deeper towards the zenith
          vec3 c = mix(uHorizon, uZenith, pow(smoothstep(0.0, 0.62, h), 0.75));
          c = mix(c, uGround, (1.0 - smoothstep(-0.2, 0.0, h)));
          float s = max(dot(d, normalize(uSun)), 0.0);
          // thin clouds on a plane above the city, stretched along the wind, fading out at the horizon
          if (h > 0.0 && uClouds > 0.0) {
            vec2 p = d.xz / (h + 0.12) * 1.6;
            p.x *= 0.55;
            float n = fbm(p + vec2(3.1, 0.0));
            float cover = smoothstep(0.62 - 0.22 * uClouds, 0.95, n) * smoothstep(0.03, 0.3, h);
            vec3 cloud = mix(vec3(0.93, 0.95, 0.98), vec3(1.0, 0.97, 0.92), pow(s, 6.0));
            c = mix(c, cloud, cover * 0.72);
          }
          // soft halo + bright core + disc
          c += uSunCol * (pow(s, 5.0) * 0.12 * uHaze + pow(s, 40.0) * 0.32 * uHaze + pow(s, 600.0) * 1.6);
          c += uSunCol * smoothstep(0.99955, 0.99985, s) * 6.0;
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1800, 48, 24), mat);
    this.dome.name = 'sky';
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -1;

    this.sun = new THREE.DirectionalLight(opts.sunColor, opts.sunIntensity);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    const S = 70;
    const cam = this.sun.shadow.camera as THREE.OrthographicCamera;
    cam.left = -S;
    cam.right = S;
    cam.top = S;
    cam.bottom = -S;
    this.sunDist = Math.max(200, 120 / Math.max(0.2, opts.sunDir.y));
    cam.near = 1;
    cam.far = this.sunDist + 200;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    // soft PCF penumbra; slightly lifted so shade keeps some sunlight colour (fades out with distance, see Engine)
    this.sun.shadow.radius = 3.5;
    this.sun.shadow.intensity = 0.74;
    this.sun.target = this.target;
    this.hemi = new THREE.HemisphereLight(opts.hemiSky, opts.hemiGround, opts.hemiIntensity);
  }

  /** withEnv = false skips the sky-dome PMREM (the caller supplies its own environment, e.g. an HDRI). */
  addTo(scene: THREE.Scene, renderer: THREE.WebGLRenderer, withEnv = true, size = 256) {
    scene.add(this.dome, this.sun, this.target, this.hemi);
    scene.fog = new THREE.Fog(this.opts.horizon, this.opts.fogNear, this.opts.fogFar);
    scene.background = new THREE.Color(this.opts.horizon);
    if (!withEnv) return;
    // environment from the sky only (cheap, consistent reflections)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const dome = this.dome.clone();
    (dome.material as THREE.ShaderMaterial) = (this.dome.material as THREE.ShaderMaterial).clone();
    envScene.add(dome);
    this.environmentTarget = pmrem.fromScene(envScene, 0.02, 1, 2000, { size });
    this.envMap = this.environmentTarget.texture;
    this.envMap.userData.shared = true;
    (dome.material as THREE.Material).dispose();
    pmrem.dispose();
    scene.environment = this.envMap;
    scene.environmentIntensity = this.opts.envIntensity;
  }

  /** Keep the shadow frustum centred on the player (snapped to texels to avoid shimmering). */
  follow(p: THREE.Vector3) {
    const cam = this.sun.shadow.camera as THREE.OrthographicCamera;
    const texel = (cam.right - cam.left) / this.sun.shadow.mapSize.x;
    const x = Math.round(p.x / texel) * texel;
    const z = Math.round(p.z / texel) * texel;
    this.target.position.set(x, 0, z);
    this.sun.position.set(x, 0, z).addScaledVector(this.opts.sunDir, this.sunDist);
    this.dome.position.set(p.x, 0, p.z);
  }

  dispose() {
    this.environmentTarget?.dispose();
    this.dome.removeFromParent(); this.hemi.removeFromParent();this.sun.removeFromParent();this.target.removeFromParent();
    this.dome.geometry.dispose();
    (this.dome.material as THREE.Material).dispose();
    this.sun.shadow.map?.dispose();
  }
}
