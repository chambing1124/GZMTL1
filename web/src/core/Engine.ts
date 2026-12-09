import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { HalfResolutionSSAOPass } from './HalfResolutionSSAOPass';
import { applyRenderBudget } from './renderBudget';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { Emitter } from './events';
import { LiteBloomPass } from './bloom';
import { PerformanceMonitor, ResolutionGovernor } from './PerformanceMonitor';

import { detectQuality, type Quality } from './quality';
export type { Quality };

interface QualityPreset {
  maxPixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  post: boolean;
  msaa: number;
  anisotropy: number;
}

export const QUALITY: Record<Quality, QualityPreset> = {
  // 依据实测（4060 笔记本、2560×1600）：DPR 1.5 + 4×MSAA 的像素/带宽开销约为 1.0 的 2.25 倍，
  // 是这类机器掉帧的主因。高画质保留后处理与阴影，但把 DPR / MSAA / 阴影贴图压到合理区间。
  low: { maxPixelRatio: 0.85, shadows: false, shadowMapSize: 512, post: false, msaa: 0, anisotropy: 2 },
  medium: { maxPixelRatio: 1.0, shadows: true, shadowMapSize: 1024, post: true, msaa: 0, anisotropy: 4 },
  high: { maxPixelRatio: 1.0, shadows: true, shadowMapSize: 1536, post: true, msaa: 0, anisotropy: 4 },
};

/**
 * Display-referred colour grade applied after tone mapping: a touch of extra saturation and contrast
 * (clean semi-realistic game look), light vignette, very fine grain and a cheap FXAA-lite edge blend.
 */
/** 1D palette LUT sampled by luminance: keeps one cohesive pastel key across the six stations. */
function makeCartoonLut(): THREE.DataTexture {
  const cols = [0x5a3f4a, 0x8f5f63, 0xd98f86, 0xffb7a3, 0xffe0bd, 0xfff4e2, 0xdff3e8, 0xbfe3ee];
  const data = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    const f = t * (cols.length - 1); const a = Math.floor(f); const b = Math.min(cols.length - 1, a + 1); const k = f - a;
    const ca = cols[a], cb = cols[b];
    const r = ((ca >> 16) & 255) * (1 - k) + ((cb >> 16) & 255) * k;
    const g = ((ca >> 8) & 255) * (1 - k) + ((cb >> 8) & 255) * k;
    const bl = (ca & 255) * (1 - k) + (cb & 255) * k;
    data[i * 4] = r; data[i * 4 + 1] = g; data[i * 4 + 2] = bl; data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, 256, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return tex;
}

const GradeShader = {
  name: 'GZL1Grade',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uSaturation: { value: 1.08 },
    uContrast: { value: 1.08 },
    uLift: { value: new THREE.Vector3(0.004, 0.004, 0.006) },
    uTint: { value: new THREE.Vector3(1.0, 0.995, 0.985) },
    uShadowTint: { value: new THREE.Vector3(1, 1, 1) },
    uHighlightTint: { value: new THREE.Vector3(1, 1, 1) },
    uVignette: { value: 0.16 },
    uGrain: { value: 0.012 },
    uTime: { value: 0 },
    uFade: { value: 0 },
    /** highlight bloom from LiteBloomPass (0 = off): screen-blended after tone mapping */
    uBloom: { value: 0 },
    tLut: { value: null as THREE.Texture | null },
    uLut: { value: 0.0 },
    tBloomTight: { value: null as THREE.Texture | null },
    tBloomWide: { value: null as THREE.Texture | null },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uSaturation, uContrast, uVignette, uGrain, uTime, uFade, uBloom;
    uniform sampler2D tBloomTight, tBloomWide, tLut;
    uniform float uLut;
    uniform vec3 uLift, uTint, uShadowTint, uHighlightTint;
    varying vec2 vUv;
    float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 px = 1.0 / uResolution;
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      // FXAA-lite: blend toward neighbourhood average where local luma contrast is high
      vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb;
      vec3 s = texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb;
      vec3 e = texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb;
      vec3 w = texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb;
      float lc = luma(c);
      float lmin = min(lc, min(min(luma(n), luma(s)), min(luma(e), luma(w))));
      float lmax = max(lc, max(max(luma(n), luma(s)), max(luma(e), luma(w))));
      float edge = smoothstep(0.06, 0.25, lmax - lmin);
      c = mix(c, (n + s + e + w + c * 2.0) / 6.0, edge * 0.55);
      // highlight bloom: linear glow soft-compressed to 0..1, screen blend (never pushes past white)
      if (uBloom > 0.0) {
        vec3 b = texture2D(tBloomTight, vUv).rgb * 0.6 + texture2D(tBloomWide, vUv).rgb * 0.4;
        vec3 g = 1.0 - exp(-b * uBloom);
        c = 1.0 - (1.0 - c) * (1.0 - g);
      }
      // grade
      float l = luma(c);
      c = mix(vec3(l), c, uSaturation);
      c = (c - 0.5) * uContrast + 0.5;
      c = c * uTint + uLift * (1.0 - c);
      float split = smoothstep(0.18, 0.72, luma(c));
      c *= mix(uShadowTint, uHighlightTint, split);
      if (uLut > 0.001) {
        float lum = clamp(luma(c), 0.0, 1.0);
        vec3 lut = texture2D(tLut, vec2(lum, 0.5)).rgb;
        c = mix(c, lut, uLut * (1.0 - abs(lum - 0.5) * 0.55));
      }
      // vignette
      vec2 d = vUv - 0.5;
      d.x *= uResolution.x / uResolution.y;
      c *= 1.0 - uVignette * smoothstep(0.35, 1.05, length(d));
      // grain
      c += (hash(vUv * uResolution + fract(uTime) * 91.7) - 0.5) * uGrain;
      c = mix(c, vec3(0.0), uFade);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }
  `,
};

/**
 * Per-scene render look: tone-mapping operator, exposure and an optional highlight bloom.
 * Outdoor scenes switch to the dusk look on enter; everything else uses DEFAULT_LOOK.
 */
export interface Look {
  toneMapping: THREE.ToneMapping;
  exposure: number;
  /** null = no bloom. threshold is in linear scene luminance (before exposure / tone mapping). */
  bloom: { strength: number; radius: number; threshold: number } | null;
}

export const DEFAULT_LOOK: Look = { toneMapping: THREE.NeutralToneMapping, exposure: 1.0, bloom: null };

export type GradeOptions = Partial<{ saturation: number; contrast: number; vignette: number; grain: number; tint: [number, number, number]; shadowTint: [number, number, number]; highlightTint: [number, number, number] }>;

export interface EngineEvents {
  resize: { width: number; height: number };
  quality: Quality;
  fps: number;
}

/** Owns the WebGL renderer, the shared first-person camera and the frame loop. */
export class Engine extends Emitter<EngineEvents> {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  scene: THREE.Scene = new THREE.Scene();
  quality: Quality = detectQuality();
  /** Multiplier on the preset pixel ratio, driven by the dynamic-resolution governor. */
  dynamicScale = 1;
  onUpdate: (dt: number, t: number) => void = () => {};

  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  /** created with the composer (small render targets only), bypassed while the look has no bloom */
  private bloomPass: LiteBloomPass | null = null;
  private look: Look = DEFAULT_LOOK;
  /** last grade set by the active scene, re-applied when a quality change rebuilds the composer */
  private grade: GradeOptions = {};
  private gradePass: ShaderPass | null = null;
  private dofUserEnabled = false;   // 默认关：第一人称城市漫游里景深只有开销、没有收益
  private ssaoUserEnabled = true;
  private bloomUserEnabled = true;
  private lastCamPos: THREE.Vector3 | null = null;
  private lastCamRotation: THREE.Quaternion | null = null;
  private stillFor = 0;
  private expensivePostSuspended = false;
  private postRecoverySeconds = 0;
  private ssaoPass: SSAOPass | null = null;
  private bokehPass: BokehPass | null = null;
  /** city scenes ask for SSAO + DOF; only built on high quality */
  private cityPost = false;
  private timer = new THREE.Timer();
  private running = false;
  private readonly performanceMonitor = new PerformanceMonitor();
  private readonly resolutionGovernor = new ResolutionGovernor();
  fade = 0;

  constructor(readonly canvas: HTMLCanvasElement) {
    super();
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
      preserveDrawingBuffer: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // A composer renders several passes. Reset once per complete frame, not per pass.
    this.renderer.info.autoReset = false;
    // Khronos PBR Neutral keeps hue and saturation (AgX greyed the whole frame)
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.camera = new THREE.PerspectiveCamera(66, 1, 0.05, 2500);
    this.camera.rotation.order = 'YXZ';
    window.addEventListener('resize', () => this.resize());
    // ?nopause=1：无头/自动化测试用，禁用"标签页隐藏时暂停计时"（否则 headless 下 dt 恒为 0）
    if (!/[?&]nopause=1/.test(location.search)) this.timer.connect(document);
  }

  get preset(): QualityPreset {
    return QUALITY[this.quality];
  }

  get maxAnisotropy(): number {
    return Math.min(this.preset.anisotropy, this.renderer.capabilities.getMaxAnisotropy());
  }

  setQuality(q: Quality) {
    this.quality = q;
    this.dynamicScale = 1;
    this.performanceMonitor.reset();
    this.resolutionGovernor.reset();
    this.expensivePostSuspended = false;
    this.postRecoverySeconds = 0;
    applyRenderBudget(this.scene, this.preset.shadowMapSize, this.maxAnisotropy);
    const p = this.preset;
    this.renderer.shadowMap.enabled = p.shadows;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.shadowMap.autoUpdate = false;   // 阴影改为按需刷新，避免每帧重画阴影
    this.buildComposer();
    this.setLook(this.look);
    this.resize();
    // materials need recompiling when the shadow map toggles
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!m) return;
      (Array.isArray(m) ? m : [m]).forEach((mm) => (mm.needsUpdate = true));
    });
    this.emit('quality', q);
  }

  /** 逐个释放 pass 自己持有的 RT/纹理：composer.dispose() 只管它自己的两个 RT */
  private releasePasses() {
    const anyPass = (p: unknown) => (p as { dispose?: () => void })?.dispose?.();
    const lut = this.gradePass?.uniforms?.tLut?.value as THREE.Texture | undefined;
    for (const p of this.composer?.passes ?? []) anyPass(p);
    lut?.dispose?.();
    this.ssaoPass = null; this.bokehPass = null; this.bloomPass = null; this.gradePass = null;
  }

  private buildComposer() {
    this.releasePasses();
    this.composer?.dispose();
    this.composer = null;
    this.bloomPass?.dispose();
    this.bloomPass = null;
    this.renderPass = null;
    this.gradePass = null;
    this.ssaoPass = null;
    this.bokehPass = null;
    this.renderer.toneMapping = this.look.toneMapping;
    if (!this.preset.post) return;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
      type: THREE.HalfFloatType,
      samples: this.preset.msaa,
    });
    this.composer = new EffectComposer(this.renderer, rt);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    if (this.cityPost && this.quality === 'high') {
      // soft contact depth without gritty grime
      this.ssaoPass = new HalfResolutionSSAOPass(this.scene, this.camera, Math.max(1, Math.ceil(size.x / 2)), Math.max(1, Math.ceil(size.y / 2)), 16);
      this.ssaoPass.kernelRadius = 8;
      this.ssaoPass.minDistance = 0.0015;
      this.ssaoPass.maxDistance = 0.16;
      this.ssaoPass.enabled = this.ssaoUserEnabled;
      this.composer.addPass(this.ssaoPass);
      if (this.dofUserEnabled) {
        this.bokehPass = new BokehPass(this.scene, this.camera, { focus: 30, aperture: 0.000006, maxblur: 0.002 });
        this.bokehPass.enabled = false;
        this.composer.addPass(this.bokehPass);
      }
    }
    this.bloomPass = new LiteBloomPass();
    this.bloomPass.enabled = false;
    this.composer.addPass(this.bloomPass); // reads the HDR scene buffer, writes only its own small targets
    this.composer.addPass(new OutputPass());
    this.gradePass = new ShaderPass(GradeShader);
    const lutTex = makeCartoonLut();
    (this.gradePass.uniforms as typeof GradeShader.uniforms).tLut.value = lutTex;
    (this.gradePass.uniforms as typeof GradeShader.uniforms).uLut.value = 0.0;
    const gu = this.gradePass.uniforms as typeof GradeShader.uniforms;
    gu.tBloomTight.value = this.bloomPass.tight.texture;
    gu.tBloomWide.value = this.bloomPass.wide.texture;
    this.composer.addPass(this.gradePass);
    this.applyGrade();
  }

  setScene(scene: THREE.Scene) {
    this.scene = scene;
    applyRenderBudget(scene, this.preset.shadowMapSize, this.maxAnisotropy);
    this.lastShadowCam = null;
    this.lastCamPos = null;
    this.lastCamRotation = null;
    this.stillFor = 0;
    if (this.renderPass) this.renderPass.scene = scene;
    if (this.ssaoPass) this.ssaoPass.scene = scene;
    if (this.bokehPass) this.bokehPass.scene = scene;
  }

  /** Settings survive scene/quality rebuilds; DOF is opt-in and allocates no targets by default. */
  setPostFX(opts: { ssao?: boolean; dof?: boolean; bloom?: boolean }) {
    const rebuild = opts.dof !== undefined && opts.dof !== this.dofUserEnabled;
    if (opts.dof !== undefined) this.dofUserEnabled = opts.dof;
    if (opts.ssao !== undefined) this.ssaoUserEnabled = opts.ssao;
    if (opts.bloom !== undefined) this.bloomUserEnabled = opts.bloom;
    if (rebuild) {
      this.stillFor = 0;
      this.lastCamPos = null;
      this.lastCamRotation = null;
      this.buildComposer();
      this.resize();
    }
    if (this.ssaoPass) this.ssaoPass.enabled = this.ssaoUserEnabled;
    this.setLook(this.look);
  }

  /** 移动中关掉景深：跑动时 DOF 既没有观感收益，又要多一遍全屏采样。 */
  setMoving(moving: boolean) {
    if (moving) {
      this.stillFor = 0;
      if (this.bokehPass) this.bokehPass.enabled = false;
    }
  }

  /** Tune the SSAO contact-shadow pass (only exists after setCityPost(true) on high quality). */
  setSSAO(opts: { kernelRadius?: number; minDistance?: number; maxDistance?: number }) {
    if (!this.ssaoPass) return;
    if (opts.kernelRadius !== undefined) this.ssaoPass.kernelRadius = opts.kernelRadius;
    if (opts.minDistance !== undefined) this.ssaoPass.minDistance = opts.minDistance;
    if (opts.maxDistance !== undefined) this.ssaoPass.maxDistance = opts.maxDistance;
  }

  /** City scenes opt into SSAO + DOF; the passes are only built on high quality. */
  setCityPost(on: boolean) {
    if (this.cityPost === on) return;
    this.cityPost = on;
    this.buildComposer();
    this.setLook(this.look);
    this.resize();
  }

  /**
   * Switch tone mapping, exposure and bloom for the active scene. Bloom (LiteBloomPass) reads the
   * HDR buffer before the tone-mapping OutputPass and is added in the grade pass; presets without
   * post-processing get tone mapping and exposure only.
   */
  setLook(look: Look) {
    this.look = look;
    this.renderer.toneMapping = look.toneMapping;
    this.renderer.toneMappingExposure = look.exposure;
    const bp = this.bloomPass;
    if (bp) {
      bp.enabled = this.bloomUserEnabled && !!look.bloom;
      if (look.bloom) {
        bp.strength = look.bloom.strength;
        bp.radius = look.bloom.radius;
        bp.threshold = look.bloom.threshold;
      }
    }
    // the grade composites glow as 1 - exp(-glow * uBloom); x4 maps strength 0.1..0.4 to a faint..obvious halo
    if (this.gradePass) (this.gradePass.uniforms as typeof GradeShader.uniforms).uBloom.value = bp?.enabled && look.bloom ? look.bloom.strength * 4 : 0;
  }

  /** Smooth eye adaptation between the platform, concourse and street. */
  setExposure(v: number) {
    this.look = { ...this.look, exposure: v };
    this.renderer.toneMappingExposure = v;
  }

  /** Adjust grade parameters per scene (e.g. warmer outdoors, cooler underground). Kept across quality changes. */
  setGrade(opts: GradeOptions) {
    this.grade = { ...this.grade, ...opts };
    this.applyGrade();
  }

  private applyGrade() {
    if (!this.gradePass) return; // presets without post: stored, applied when a composer exists
    const u = this.gradePass.uniforms as typeof GradeShader.uniforms;
    const g = this.grade;
    if (g.saturation !== undefined) u.uSaturation.value = g.saturation;
    if (g.contrast !== undefined) u.uContrast.value = g.contrast;
    if (g.vignette !== undefined) u.uVignette.value = g.vignette;
    if (g.grain !== undefined) u.uGrain.value = g.grain;
    if (g.tint) u.uTint.value.set(...g.tint);
    if (g.shadowTint) u.uShadowTint.value.set(...g.shadowTint);
    if (g.highlightTint) u.uHighlightTint.value.set(...g.highlightTint);
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, this.preset.maxPixelRatio) * this.dynamicScale;
    this.renderer.setPixelRatio(Math.max(0.5, pr));
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
      const s = this.renderer.getDrawingBufferSize(new THREE.Vector2());
      (this.gradePass!.uniforms as typeof GradeShader.uniforms).uResolution.value.copy(s);
    }
    this.emit('resize', { width: w, height: h });
  }

  start() {
    if (this.running) return;
    this.running = true;
    const loop = (now: number) => {
      if (!this.running) return;
      requestAnimationFrame(loop);
      this.timer.update(now);
      const realDt = this.timer.getDelta();
      const dt = Math.min(realDt, 0.1);
      const t = this.timer.getElapsed();
      const updateStart = performance.now();
      this.onUpdate(dt, t);
      const renderStart = performance.now();
      this.render(t, dt);
      const renderEnd = performance.now();
      const frame = this.performanceMonitor.record(realDt, renderStart - updateStart, renderEnd - renderStart);
      if (frame) {
        this.emit('fps', frame.fps);
        if (frame.p95 > 20) {
          this.expensivePostSuspended = true;
          this.postRecoverySeconds = 0;
        } else if (frame.p95 < 17.2) {
          this.postRecoverySeconds += Math.min(1, frame.seconds);
          if (this.postRecoverySeconds >= 6) this.expensivePostSuspended = false;
        } else this.postRecoverySeconds = 0;
        const scale = this.resolutionGovernor.next(frame, this.dynamicScale);
        if (scale !== this.dynamicScale) { this.dynamicScale = scale; this.resize(); }
        const info = this.renderer.info;
        const stats = {
          ...frame, fps: Math.round(frame.fps), scale: this.dynamicScale,
          calls: info.render.calls, triangles: info.render.triangles,
          geometries: info.memory.geometries, textures: info.memory.textures,
          programs: info.programs?.length ?? 0,
        };
        (globalThis as any).__gzl1Stats = stats;
        (globalThis as any).__gzl1Frame = stats;
      }
    };
    requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    this.performanceMonitor.reset();
    this.resolutionGovernor.reset();
  }

  private shadowElapsed = 0;
  private lastShadowCam: THREE.Vector3 | null = null;

  render(t = this.timer.getElapsed(), dt = 1 / 60) {
    this.renderer.info.reset();
    // 阴影按需更新：只有相机真的移动（>1.2m）或外部请求时才重画。
    // 原来"每 3 帧无条件刷新"在站着不动时也在重算全部投射物，是纯浪费。
    if (this.renderer.shadowMap.enabled) {
      this.shadowElapsed += dt;
      const p = this.camera.position;
      const moved = !this.lastShadowCam || this.lastShadowCam.distanceToSquared(p) > 1.44;
      // Dynamic trains/NPCs must still refresh while the camera is stationary.
      const interval = this.quality === 'high' ? 1 / 15 : 1 / 10;
      if (moved || this.shadowElapsed >= interval) {
        this.renderer.shadowMap.needsUpdate = true;
        this.shadowElapsed = 0;
        (this.lastShadowCam ??= new THREE.Vector3()).copy(p);
      }
    }
    // 景深：移动时关掉（跑动看不出景深，还多一遍全屏采样），站定 1.2s 后再开
    if (this.ssaoPass || this.bokehPass) {
      const step = this.lastCamPos ? this.camera.position.distanceTo(this.lastCamPos) : 0;
      const turn = this.lastCamRotation ? this.camera.quaternion.angleTo(this.lastCamRotation) : 0;
      (this.lastCamPos ??= new THREE.Vector3()).copy(this.camera.position);
      (this.lastCamRotation ??= new THREE.Quaternion()).copy(this.camera.quaternion);
      if (step > 0.001 || turn > 0.001) this.stillFor = 0;
      else this.stillFor += dt;
      if (this.ssaoPass) this.ssaoPass.enabled = this.ssaoUserEnabled && !this.expensivePostSuspended && this.stillFor > 0.3;
      if (this.bokehPass) this.bokehPass.enabled = this.dofUserEnabled && !this.expensivePostSuspended && this.stillFor > 1.2;
    }
    if (this.composer && this.gradePass) {
      const u = this.gradePass.uniforms as typeof GradeShader.uniforms;
      u.uTime.value = t;
      u.uFade.value = this.fade;
      this.composer.render(dt);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  /** 切站后释放渲染列表与残留 GPU 资源（阴影贴图、骨骼贴图由各自 dispose 负责） */
  releaseGpuCaches() {
    this.renderer.renderLists.dispose();
    this.renderer.shadowMap.needsUpdate = true;
    this.lastShadowCam = null;
    this.shadowElapsed = 0;
  }

  /** Render one frame and return it as a JPEG data URL (used for check-in share cards). */
  snapshot(quality = 0.9): string {
    this.render();
    return this.canvas.toDataURL('image/jpeg', quality);
  }
}
