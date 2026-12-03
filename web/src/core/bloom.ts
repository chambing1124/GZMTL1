import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

/** bright pass: 4 bilinear taps (a 4x4 box of full-res texels) -> threshold with a soft knee -> clamp */
const BRIGHT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uTexel;
  uniform float uThreshold;
  varying vec2 vUv;
  void main() {
    vec3 c = 0.25 * (texture2D(tDiffuse, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tDiffuse, vUv + uTexel * vec2(1.0, -1.0)).rgb
                   + texture2D(tDiffuse, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tDiffuse, vUv + uTexel * vec2(1.0, 1.0)).rgb);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c *= smoothstep(uThreshold, uThreshold * 1.5, l);
    // a sun glint on smooth glass is ~50x the threshold; clamped it stays a sparkle with a soft rim
    gl_FragColor = vec4(min(c, vec3(3.0)), 1.0);
  }
`;

/** 9-tap Gaussian folded into 5 bilinear taps */
const BLUR = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uDir;
  varying vec2 vUv;
  void main() {
    vec3 s = texture2D(tDiffuse, vUv).rgb * 0.2270270270;
    s += (texture2D(tDiffuse, vUv + uDir * 1.3846153846).rgb + texture2D(tDiffuse, vUv - uDir * 1.3846153846).rgb) * 0.3162162162;
    s += (texture2D(tDiffuse, vUv + uDir * 3.2307692308).rgb + texture2D(tDiffuse, vUv - uDir * 3.2307692308).rgb) * 0.0702702703;
    gl_FragColor = vec4(s, 1.0);
  }
`;

/**
 * Cheap highlight bloom for the outdoor look. Bright pass at 1/4 resolution, separable blur at 1/4
 * (tight core) and 1/8 (wide halo): six small passes and no full-resolution pass at all. It does not
 * composite: the grade pass samples `tight` / `wide` and screen-blends them after tone mapping, so
 * the scene buffer is never touched (needsSwap = false).
 */
export class LiteBloomPass extends Pass {
  threshold = 1.6;
  strength = 0.2;
  /** 0..1, blur spread */
  radius = 0.35;
  readonly tight: THREE.WebGLRenderTarget;
  readonly wide: THREE.WebGLRenderTarget;
  private tmpTight: THREE.WebGLRenderTarget;
  private tmpWide: THREE.WebGLRenderTarget;
  private bright = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1 } },
    vertexShader: VERT,
    fragmentShader: BRIGHT,
    depthTest: false,
    depthWrite: false,
  });
  private blur = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2() } },
    vertexShader: VERT,
    fragmentShader: BLUR,
    depthTest: false,
    depthWrite: false,
  });
  private copy = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: VERT,
    fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main() { gl_FragColor = texture2D(tDiffuse, vUv); }',
    depthTest: false,
    depthWrite: false,
  });
  private quad = new FullScreenQuad();
  private full = new THREE.Vector2(1, 1);

  constructor() {
    super();
    this.needsSwap = false;
    const rt = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.tight = rt();
    this.tmpTight = rt();
    this.wide = rt();
    this.tmpWide = rt();
  }

  override setSize(width: number, height: number) {
    this.full.set(Math.max(1, width), Math.max(1, height));
    const q = (d: number) => Math.max(1, Math.round(d));
    this.tight.setSize(q(width / 4), q(height / 4));
    this.tmpTight.setSize(q(width / 4), q(height / 4));
    this.wide.setSize(q(width / 8), q(height / 8));
    this.tmpWide.setSize(q(width / 8), q(height / 8));
  }

  override render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    const pass = (m: THREE.ShaderMaterial, src: THREE.Texture, dst: THREE.WebGLRenderTarget) => {
      m.uniforms.tDiffuse.value = src;
      this.quad.material = m;
      renderer.setRenderTarget(dst);
      this.quad.render(renderer);
    };
    this.bright.uniforms.uThreshold.value = this.threshold;
    this.bright.uniforms.uTexel.value.set(1 / this.full.x, 1 / this.full.y);
    pass(this.bright, read.texture, this.tight);
    const spread = 0.6 + this.radius * 1.6;
    const blur2 = (a: THREE.WebGLRenderTarget, b: THREE.WebGLRenderTarget) => {
      this.blur.uniforms.uDir.value.set(spread / a.width, 0);
      pass(this.blur, a.texture, b);
      this.blur.uniforms.uDir.value.set(0, spread / a.height);
      pass(this.blur, b.texture, a);
    };
    blur2(this.tight, this.tmpTight);
    pass(this.copy, this.tight.texture, this.wide);
    blur2(this.wide, this.tmpWide);
    renderer.autoClear = autoClear;
  }

  override dispose() {
    for (const t of [this.tight, this.tmpTight, this.wide, this.tmpWide]) t.dispose();
    this.bright.dispose();
    this.blur.dispose();
    this.copy.dispose();
    this.quad.dispose();
  }
}
