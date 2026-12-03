import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Character, outfitFor } from '../world/character';
import { textBoard } from '../world/markers';

const T = (() => {
  const brick = document.createElement('canvas'); brick.width = 512; brick.height = 512;
  const b = brick.getContext('2d')!; b.fillStyle = '#777972'; b.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 20) for (let x = -20; x < 512; x += 40) {
    const off = (y / 20) % 2 ? 20 : 0;
    const v = 100 + Math.random() * 25; b.fillStyle = 'rgb(' + v + ',' + (v + 2) + ',' + (v - 3) + ')';
    b.fillRect(x + off + 1, y + 1, 38, 18);
    b.fillStyle = 'rgba(40,42,40,.28)'; b.fillRect(x + off, y + 19, 40, 2);
  }
  const nt = new THREE.CanvasTexture(brick); nt.wrapS = nt.wrapT = THREE.RepeatWrapping; nt.colorSpace = THREE.SRGBColorSpace; nt.repeat.set(3, 4);
  return nt;
})();
const TILE = (() => {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d')!;
  g.fillStyle = '#3f5350'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 18) { g.fillStyle = y % 36 ? '#4c6762' : '#39534f'; g.fillRect(0, y, 256, 16); g.fillStyle = 'rgba(20,30,28,.5)'; g.fillRect(0, y + 16, 256, 2); }
  for (let x = 0; x < 256; x += 20) { g.fillStyle = 'rgba(15,25,23,.25)'; g.fillRect(x, 0, 1.5, 256); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(8, 8); return t;
})();
const STONE = (() => {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d')!;
  g.fillStyle = '#a7a29a'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) { const v = 120 + Math.random() * 70; g.fillStyle = 'rgba(' + v + ',' + v + ',' + (v - 4) + ',.12)'; g.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 8, 1 + Math.random() * 3); }
  for (let y = 0; y < 256; y += 64) { g.strokeStyle = 'rgba(55,55,52,.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(5, 5); return t;
})();
const mat = (color: number, map?: THREE.Texture, rough = 0.82) => new THREE.MeshStandardMaterial({ color, map, roughness: rough });
const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return o;
};

export function buildChenjiaci(): THREE.Group {
  const g = new THREE.Group();
  const brick = mat(0xd2cfc3, T, 0.92), cream = mat(0xe4dccb, STONE, 0.9), green = mat(0x5c7d74, TILE, 0.85), dark = mat(0x2b211b, undefined, 0.7), bronze = mat(0x6f5a3c, undefined, 0.45);
  const roofBasic = new THREE.MeshBasicMaterial({ color: 0x8fb3a6, map: TILE });
  g.add(box(22, 0.5, 9, 0, 0.25, 0, mat(0xa7a29a, STONE, 0.9)));
  for (let i = 0; i < 4; i++) g.add(box(9 - i * 0.7, 0.16, 0.6, 0, 0.1 + i * 0.16, 5.0 + i * 0.35, mat(0xb5aea1, STONE, 0.9)));
  g.add(box(18, 6.8, 1.4, 0, 3.6, 0, brick));
  g.add(box(4.3, 4.4, 0.3, 0, 2.7, 0.75, dark));
  const arch = new THREE.Mesh(new THREE.CircleGeometry(2.15, 28, 0, Math.PI), dark); arch.position.set(0, 4.9, 0.76); g.add(arch);
  for (const sx of [-2.5, 2.5]) g.add(box(0.38, 4.5, 0.35, sx, 2.8, 0.84, cream));
  g.add(box(5.7, 0.45, 0.36, 0, 5.12, 0.84, cream));
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.35), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '陈氏书院', size: 120, color: '#24231f', weight: 700, font: "'KaiTi','STKaiti',serif" }, { text: 'CHEN CLAN ACADEMY', size: 26, color: '#565147' }], 1024, 300, '#ddd4c0'), roughness: 0.8 }));
  plaque.position.set(0, 6.0, 0.9); g.add(plaque);
  // roof slopes with tile texture
  const slope = (s: number) => { const o = box(20.5, 0.24, 4.6, 0, 8.2, s * 2.0, roofBasic); o.rotation.x = s * -0.42; g.add(o); };
  slope(1); slope(-1);
  // warm timber soffit + cream fascia: the roof is never a black band
  for (const s of [-1, 1]) {
    const sof = box(20.0, 0.16, 4.4, 0, 7.95, s * 2.0, roofBasic); sof.rotation.x = s * -0.42; g.add(sof);
    g.add(box(20.6, 0.34, 0.42, 0, 7.1, s * 3.55, mat(0xd8c9b0, STONE, 0.85)));
    for (let i = -18; i <= 18; i++) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.34, 8), mat(0x78988f, undefined, 0.85)); t.rotation.x = Math.PI / 2; t.position.set(i * 0.56, 7.05, s * 3.58); g.add(t); }
  }
  g.add(box(21, 0.38, 0.5, 0, 9.0, 0, roofBasic));
  for (let i = -8; i <= 8; i++) {
    const c = box(0.18, 0.34 + (i % 3) * 0.12, 0.18, i * 1.2, 9.18, 0, i % 3 === 0 ? mat(0x8d6b45) : mat(0x566f68));
    c.castShadow = true; g.add(c);
  }
  // raised tile ribs across both roof slopes: reads as a tiled Lingnan roof, not a flat slab
  for (const s of [-1, 1]) for (let i = -18; i <= 18; i++) {
    const rib = box(0.07, 0.05, 4.35, i * 0.56, 8.3, s * 2.0, new THREE.MeshBasicMaterial({ color: i % 3 ? 0x78988c : 0x5d7b72 }));
    rib.rotation.x = s * -0.42; g.add(rib);
  }
  // ceramic ridge figures
  for (let i = -7; i <= 7; i++) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.42, 0.18), new THREE.MeshBasicMaterial({ color: [0xc9a35a, 0x8d5b4c, 0x5f7f75, 0xd7c7a5][Math.abs(i) % 4] }));
    f.position.set(i * 1.35, 9.35, 0); g.add(f);
  }
  // eave fascia and rolled tile ends, so the roof reads as a tiled Chinese roof instead of a black slab
  g.add(box(21.4, 0.28, 0.35, 0, 7.15, 3.55, cream));
  for (let i = -18; i <= 18; i++) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.34, 8), mat(0x78988f, undefined, 0.85));
    c.rotation.x = Math.PI / 2; c.position.set(i * 0.56, 7.15, 3.58); c.castShadow = true; g.add(c);
  }
  for (const sx of [-10.5, 10.5]) {
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.9, 8), mat(0x78988f, undefined, 0.85));
    tip.position.set(sx, 7.35, 3.55); tip.rotation.z = Math.PI / 2; g.add(tip);
  }
  // side walls and green caps
  for (const sx of [-12, 12]) {
    g.add(box(5.5, 4.8, 6.5, sx, 2.4, 0, brick));
    g.add(box(5.7, 0.3, 6.8, sx, 4.95, 0, green));
    for (let k = 0; k < 3; k++) g.add(box(0.18, 1.2, 1.4, sx - Math.sign(sx) * 2.8, 2.5 + k * 1.2, 0, cream));
  }
  // stone lions
  for (const sx of [-5.4, 5.4]) {
    g.add(box(1.3, 0.5, 1.4, sx, 0.25, 3.2, cream));
    g.add(box(0.8, 1.1, 1.0, sx, 1.05, 3.2, mat(0xb1aca1, STONE, 0.9)));
    g.add(box(0.7, 0.7, 0.8, sx, 1.8, 2.9, mat(0xb1aca1, STONE, 0.9)));
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 10), mat(0xb1aca1, STONE, 0.9)); h.position.set(sx, 2.3, 2.85); g.add(h);
    const mane = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.1, 8, 16), mat(0x9e998e, STONE, 0.9)); mane.position.set(sx, 2.3, 2.85); g.add(mane);
  }
  // dark timber doors, lanterns
  for (const sx of [-1.9, 1.9]) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.7, 12), mat(0x9d3e32, undefined, 0.65)); l.position.set(sx, 4.2, 1.2); g.add(l);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 12), bronze); cap.position.set(sx, 4.57, 1.2); g.add(cap);
  }
  return g;
}

export function buildStationExit(): THREE.Group {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0xb8bcba, roughness: 0.25, metalness: 0.8 });
  const enamel = new THREE.MeshStandardMaterial({ color: 0xe7e8e3, roughness: 0.45, metalness: 0.15 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xb9d7dc, roughness: 0.08, metalness: 0, transmission: 0.65, transparent: true, opacity: 0.35, thickness: 0.02 });
  const granite = new THREE.MeshStandardMaterial({ color: 0x8f8e88, roughness: 0.7 });
  g.add(box(10, 0.25, 6, 0, 0.125, 0, granite));
  for (const x of [-4.4, 4.4]) for (const z of [-2.4, 2.4]) g.add(box(0.24, 4.4, 0.24, x, 2.2, z, steel));
  g.add(box(10, 0.3, 6, 0, 4.5, 0, enamel));
  g.add(box(10, 1.0, 0.25, 0, 3.9, 2.9, enamel));
  const signTex = textBoard([{ text: '陈家祠站', size: 86, color: '#232624', weight: 700 }, { text: 'CHEN CLAN ACADEMY STATION · 1', size: 24, color: '#505550' }], 1024, 220, '#eceee8');
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 0.92), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 }));
  signMesh.position.set(0, 3.35, 3.04); g.add(signMesh);
  for (const x of [-3.4, 0, 3.4]) {
    const p = box(0.05, 1.6, 1.4, x, 1.2, 2.6, glass); g.add(p);
    g.add(box(0.08, 0.08, 1.5, x, 2.0, 2.6, steel));
  }
  g.add(box(4.4, 0.18, 1.2, 0, 0.62, 2.0, granite));
  return g;
}

export function openChenjiaciVista(host: HTMLElement): () => void {
  const root = document.createElement('div');
  root.style.cssText = 'position:fixed;inset:0;z-index:80;background:#9db8c4;';
  const canvas = document.createElement('canvas'); canvas.style.cssText = 'width:100%;height:100%;display:block'; root.append(canvas);
  const close = document.createElement('button'); close.textContent = '关闭取景  Esc'; close.style.cssText = 'position:absolute;right:22px;top:18px;padding:10px 16px;border:0;border-radius:8px;background:rgba(20,28,30,.72);color:#fff;font:500 14px system-ui;cursor:pointer'; root.append(close);
  const hint = document.createElement('div'); hint.textContent = '陈家祠站 C 口 · 35mm 纪实取景'; hint.style.cssText = 'position:absolute;left:22px;bottom:18px;padding:10px 14px;border-radius:8px;background:rgba(20,28,30,.55);color:#fff;font:500 13px system-ui;letter-spacing:.04em'; root.append(hint);
  host.append(root);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.98;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(250, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'varying vec3 vP; void main(){ float h=clamp(normalize(vP).y*.9+.22,0.0,1.0); vec3 c=mix(vec3(.82,.87,.86), vec3(.42,.64,.80), h); gl_FragColor=vec4(c,1.0); }',
  }));
  scene.add(sky); scene.background = new THREE.Color(0x8fb6c9); scene.fog = new THREE.FogExp2(0xbdd3dc, 0.0055);
  const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 120); camera.position.set(10, 1.72, 30); camera.lookAt(-2, 4.2, 0);
  const sun = new THREE.DirectionalLight(0xffefd6, 2.15); sun.position.set(-20, 28, 20); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -30; sun.shadow.camera.right = sun.shadow.camera.top = 30; sun.shadow.camera.far = 90; sun.shadow.bias = -0.0002; scene.add(sun);
  scene.add(new THREE.HemisphereLight(0xc4deea, 0x7d7265, 1.25));
  const ambient = new THREE.AmbientLight(0xb4c8d2, 0.55); scene.add(ambient);
  // plaza
  const plaza = new THREE.Mesh(new THREE.PlaneGeometry(90, 70), mat(0xb5b0a4, STONE, 0.95)); plaza.rotation.x = -Math.PI / 2; plaza.receiveShadow = true; scene.add(plaza);
  const gate = buildChenjiaci(); gate.position.set(-2, 0, 0); gate.rotation.y = 0; scene.add(gate);
  const station = buildStationExit(); station.position.set(14, 0, 14); station.rotation.y = -0.22; station.scale.setScalar(0.8); scene.add(station);
  // trees
  const leaf = mat(0x4c6b48, undefined, 0.9), trunk = mat(0x5f4a38, undefined, 0.9);
  for (const [x, z, s] of [[-15, 4, 1.1], [-12, -6, 0.9], [5, -8, 1.0], [17, 4, 1.2], [3, 7, 0.8]]) {
    const t = new THREE.Group();
    t.add(box(0.6 * s, 4.5 * s, 0.6 * s, 0, 2.2 * s, 0, trunk));
    for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.IcosahedronGeometry(2.3 * s, 1), leaf); f.position.set((i - 1.5) * 1.1 * s, 4.4 * s + (i % 2) * 0.7, (i % 2 ? 0.6 : -0.4) * s); f.castShadow = true; t.add(f); }
    t.position.set(x, 0, z); scene.add(t);
  }
  // people
  const people: Character[] = [];
  for (let i = 0; i < 7; i++) {
    const role = i % 3 === 0 ? 'tourist' : 'passenger';
    const p = new Character(outfitFor(role, 20 + i), 7);
    p.position.set(-8 + i * 2.3, 0, 5.6 + (i % 3) * 1.6);
    p.rotation.y = 2.8 + (i % 2) * 0.2; p.activity = 'walk'; p.speed = 0.9; p.stride = i * 0.7;
    p.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    scene.add(p); people.push(p);
  }
  const composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera));
  const ssao = new SSAOPass(scene, camera, innerWidth, innerHeight); ssao.kernelRadius = 10; ssao.minDistance = 0.002; ssao.maxDistance = 0.2; composer.addPass(ssao);
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.08, 0.4, 1.2); composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const clock = new THREE.Clock(); let raf = 0;
  const tick = () => { const dt = Math.min(0.05, clock.getDelta()); people.forEach((p) => p.update(dt)); composer.render(); raf = requestAnimationFrame(tick); };
  const resize = () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); composer.setSize(innerWidth, innerHeight); };
  addEventListener('resize', resize);
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') doClose(); };
  addEventListener('keydown', onKey);
  const doClose = () => { cancelAnimationFrame(raf); removeEventListener('keydown', onKey); removeEventListener('resize', resize); composer.dispose(); renderer.dispose(); root.remove(); };
  close.onclick = doClose;
  tick();
  return doClose;
}
