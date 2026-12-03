import * as THREE from 'three';
import type { GameScene, SceneContext, SceneParams, ProgressFn } from './types';
import { CollisionWorld } from '../core/Collision';
import { disposeObject } from '../core/Assets';
import { Character, outfitFor } from '../world/character';
import { textBoard } from '../world/markers';
import { buildXilangTerminal, buildFlowerMarket } from '../world/xilangKit';
import { buildMetroEntrance } from '../world/metroEntrance';

/** Xilang ground-level terminus: platform, concourse, street all at y=0; one clean scene. */
export default class XLWorldScene implements GameScene<'xlworld'> {
  readonly id = 'xlworld' as const;
  readonly scene = new THREE.Scene();
  readonly collision = new CollisionWorld();
  state: 'loading' | 'ready' | 'failed' | 'used' | 'discarded' = 'loading';
  private ctx!: SceneContext;
  private people: Character[] = [];
  private flaps: { pivot: THREE.Group; dir: number }[] = [];
  private startAt: 'platform' | 'street' = 'platform';
  private zone = 'platform';
  private prevWalk = 1.6; private prevRun = 3.2; private prevEye = 1.6;

  constructor(ctx: SceneContext) { this.ctx = ctx; }

  async load(p: SceneParams['xlworld'], progress: ProgressFn) {
    this.startAt = p.start ?? 'platform';
    const s = this.scene;
    s.background = new THREE.Color(0xd9e9ee);
    // continuous ground: no floating island / white void around the station
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), new THREE.MeshStandardMaterial({ color: 0x8f907f, roughness: 0.98 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.08; ground.receiveShadow = true; s.add(ground);
    s.fog = new THREE.Fog(0xd5e5e8, 60, 170);
    const tex = this.groundTex();
    const cream = new THREE.MeshStandardMaterial({ color: 0xd8cdb9, roughness: 0.85, map: tex });
    const floor = new THREE.MeshStandardMaterial({ color: 0xc9c1b2, roughness: 0.82, map: tex });
    const steel = new THREE.MeshStandardMaterial({ color: 0x53676b, roughness: 0.4, metalness: 0.55 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x3a4346, roughness: 0.75 });
    const terra = new THREE.MeshStandardMaterial({ color: 0x9a5d44, roughness: 0.75 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x9fc9d2, roughness: 0.08, transparent: true, opacity: 0.28, transmission: 0.4 });
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, cast = true) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; s.add(o); return o;
    };
    const light = (x: number, y: number, z: number, c = 0xfff0d8, i = 7, dist = 14) => { const l = new THREE.PointLight(c, i, dist, 1.7); l.position.set(x, y, z); s.add(l); };
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x45494a, roughness: 0.95 });
    box(500, 0.05, 9, 0, -0.03, 52, roadMat, false);
    box(9, 0.05, 500, 46, -0.03, 0, roadMat, false);
    box(9, 0.05, 500, -46, -0.03, 0, roadMat, false);

    const sun = new THREE.DirectionalLight(0xffefd6, 3.6); sun.position.set(-30, 24, 18); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.025; sun.shadow.radius = 2.2;
    sun.shadow.camera.left = sun.shadow.camera.bottom = -60; sun.shadow.camera.right = sun.shadow.camera.top = 60; sun.shadow.camera.far = 150;
    sun.target.position.set(0, 0, 22); s.add(sun, sun.target);
    s.add(new THREE.HemisphereLight(0xd9ecf2, 0x6f6a5e, 0.95));
    s.add(new THREE.Mesh(new THREE.SphereGeometry(240, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: 'varying vec3 vP;void main(){float h=clamp(normalize(vP).y*.9+.2,0.0,1.0);gl_FragColor=vec4(mix(vec3(.86,.9,.88),vec3(.44,.66,.82),h),1.0);}',
    })));

    // PLATFORM
    box(28, 0.25, 15, 0, -0.14, -15, floor);
    for (const x of [-12, -6, 6, 12]) for (const z of [-21, -15, -9]) box(0.28, 4.0, 0.28, x, 2.0, z, steel);
    for (const z of [-21, -15, -9]) box(25.5, 0.2, 0.24, 0, 4.05, z, steel);
    box(26, 0.08, 13.5, 0, 4.0, -15, new THREE.MeshPhysicalMaterial({ color: 0xdbe9e7, roughness: 0.3, transparent: true, opacity: 0.45 }), false);
    box(27, 0.35, 0.4, 0, 3.75, -8.0, terra, false);
    for (const x of [-9, 9]) {
      box(3.2, 0.5, 1.0, x, 0.25, -20, terra);
      for (let i = 0; i < 7; i++) { const f = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), new THREE.MeshStandardMaterial({ color: [0xd56b62, 0xe4c25e, 0xa9c98a][i % 3], roughness: 0.7 })); f.position.set(x - 1.2 + i * 0.4, 0.65, -20 + (i % 2) * 0.25); s.add(f); }
    }
    for (const x of [-6, 6]) for (const z of [-18, -12]) { box(2.8, 0.16, 0.65, x, 0.45, z, terra); box(2.8, 0.7, 0.14, x, 0.9, z - 0.35, terra); }
    const pSign = new THREE.Mesh(new THREE.PlaneGeometry(7, 0.8), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '西塱站 · 1号线', size: 72, color: '#eef0e9', weight: 700 }, { text: 'XILANG · LINE 1', size: 24, color: '#b9c2c3' }], 1024, 200, '#27343d'), roughness: 0.65 }));
    pSign.position.set(0, 3.35, -21.8); s.add(pSign);
    for (const x of [10.5, 11.8]) { box(0.9, 2.0, 0.9, x, 1.0, -18, dark); box(0.7, 0.8, 0.05, x, 1.25, -17.53, glass, false); }
    for (const z of [-21, -15, -9]) light(0, 3.1, z, 0xffe7c6, 6, 12);
    // static terminus train beyond buffer (no floating)
    // track bed, rails, sleepers and bogies so the static train is grounded
    box(50, 0.12, 3.8, 0, 0.06, -24.6, dark, false);
    for (const z of [-25.8, -23.4]) box(50, 0.08, 0.1, 0, 0.16, z, steel, false);
    for (let x = -22; x <= 22; x += 2.2) box(0.2, 0.08, 3.2, x, 0.12, -24.6, new THREE.MeshStandardMaterial({ color: 0x6b5b4a, roughness: 0.9 }), false);
    for (const x of [-18, -12, -6, 0, 6, 12, 18]) for (const z of [-25.2, -24.0]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.18, 12), dark); wheel.rotation.z = Math.PI / 2; wheel.position.set(x, 0.35, z); s.add(wheel);
    }
    box(46, 3.0, 2.8, 0, 1.95, -24.6, new THREE.MeshStandardMaterial({ color: 0xd8dad3, roughness: 0.45, metalness: 0.2 }));
    for (let i = -8; i <= 8; i++) box(1.5, 0.85, 0.06, i * 2.4, 1.95, -23.16, dark, false);
    box(46, 0.18, 2.5, 0, 0.35, -24.6, dark, false);
    for (const x of [-4, 4]) box(0.5, 1.2, 0.6, x, 1.4, -21.7, steel);
    box(28, 0.5, 0.4, 0, 0.25, -21.6, terra);

    // CONCOURSE
    box(28, 0.25, 14, 0, -0.14, 1.0, floor);
    for (const x of [-13.2, 13.2]) box(0.3, 4.0, 14, x, 2.0, 1.0, cream);
    for (const z of [-3, 3]) for (const x of [-9, 9]) light(x, 3.1, z);
    const fill = new THREE.DirectionalLight(0xfff2df, 0.7); fill.position.set(12, 10, 10); fill.target.position.set(0, 0, 20); s.add(fill, fill.target);
    for (let i = -3; i <= 3; i++) {
      box(0.5, 1.15, 1.7, i * 2.0, 0.6, 0.5, steel);
      for (const dir of [-1, 1]) {
        const g = new THREE.Group(); g.position.set(i * 2 + dir * 0.8, 1.05, 0.5);
        const f = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.9, 0.06), glass); f.position.x = -dir * 0.37; g.add(f); s.add(g); this.flaps.push({ pivot: g, dir });
      }
    }
    for (const x of [-10, 10]) { box(1.4, 2.0, 0.9, x, 1.0, 3.2, new THREE.MeshStandardMaterial({ color: 0xc8bfae, roughness: 0.6 })); box(1.0, 0.65, 0.05, x, 1.25, 3.67, dark, false); }
    const hallSign = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 0.75), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '西塱站 · 站厅', size: 76, color: '#f4f2e8', weight: 700 }, { text: 'XILANG · CONCOURSE', size: 22, color: '#c8d4d2' }], 1024, 200, '#2f5360'), roughness: 0.6 }));
    hallSign.position.set(0, 3.5, 7.85); s.add(hallSign);
    box(4.5, 1.1, 2.0, 8.5, 0.55, 4.0, new THREE.MeshStandardMaterial({ color: 0xd3b28c, roughness: 0.7 }));
    box(4.9, 0.18, 2.3, 8.5, 1.2, 4.0, steel);

    // STREET
    const plazaTex = tex.clone(); plazaTex.needsUpdate = true; plazaTex.repeat.set(22, 14);
    const plaza = new THREE.Mesh(new THREE.PlaneGeometry(80, 48), new THREE.MeshStandardMaterial({ color: 0xbcb4a4, roughness: 0.9, map: plazaTex })); plaza.rotation.x = -Math.PI / 2; plaza.position.set(0, 0.01, 28); plaza.receiveShadow = true; s.add(plaza);
    for (const x of [-4.5, 4.5]) box(0.3, 3.0, 0.3, x, 1.5, 8.0, steel);
    box(9.3, 0.35, 0.35, 0, 3.15, 8.0, steel);
    const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.5), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '出站 · 花地大道南', size: 44, color: '#f5f2e5', weight: 700 }, { text: 'EXIT · HUADI AVE S', size: 18, color: '#cbd8d4' }], 768, 170, '#2f5360'), roughness: 0.6 }));
    exitSign.position.set(0, 2.7, 7.8); s.add(exitSign);
    // 地面站也要有个认得出的地铁口（样式与其它站统一）
    const kiosk = buildMetroEntrance('西塱', 'Xilang');
    kiosk.position.set(12.5, 0.02, 13.5); kiosk.rotation.y = -Math.PI / 2; s.add(kiosk);
    this.collision.addSegment(11.0, 9.2, 11.0, 17.8);
    this.collision.addSegment(11.0, 9.2, 16.8, 9.2);
    this.collision.addSegment(11.0, 17.8, 16.8, 17.8);
    this.collision.addSegment(16.8, 9.2, 16.8, 17.8);
    (this as any).kioskAt = new THREE.Vector3(11.2, 0.1, 13.5);

    const terminal = buildXilangTerminal(); terminal.position.set(0, 0, 48); terminal.rotation.y = Math.PI; s.add(terminal);
    s.add(buildFlowerMarket());
    for (const [x, z, c] of [[-18, 20, 0xa87d63], [18, 22, 0x78949b], [-20, 30, 0xc1a37d], [20, 32, 0x8f9b82]]) {
      box(7, 4.5, 6, x, 2.25, z, new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }));
      for (let w = 0; w < 3; w++) box(1.2, 1.4, 0.06, x - 2.2 + w * 2.2, 2.3, z - 3.04, glass, false);
      box(6.2, 0.4, 0.2, x, 3.8, z - 3.06, terra, false);
    }
    for (const [x, z] of [[-13, 18], [13, 21], [-17, 34], [17, 36]]) {
      box(0.7, 4.6, 0.7, x, 2.3, z, new THREE.MeshStandardMaterial({ color: 0x5b4636, roughness: 0.9 }));
      for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.IcosahedronGeometry(2.0, 1), new THREE.MeshStandardMaterial({ color: 0x4f6c4a, roughness: 0.9 })); f.position.set(x + (i - 1.5) * 0.9, 5.0 + (i % 2), z); f.castShadow = true; s.add(f); }
    }
    for (const [x, z] of [[-9, 15], [9, 27], [-15, 38], [15, 42]]) { box(0.14, 4.2, 0.14, x, 2.1, z, steel); box(0.5, 0.12, 0.5, x, 4.2, z, new THREE.MeshStandardMaterial({ color: 0xffedc8, emissive: 0xffd69a, emissiveIntensity: 1.1 }), false); light(x, 3.8, z, 0xffe3b8, 6, 12); }
    const backCols = [0xb8a99a, 0x9ba6a1, 0xc2b8a8, 0x8e8174, 0xb3a58f, 0xa08f7b];
    // deeper Huadi neighbourhood: two rows, side wings and a few towers
    for (let i = 0; i < 6; i++) {
      const h = 12 + (i % 3) * 5, x = -40 + i * 16;
      box(14, h, 10, x, h / 2, 78, new THREE.MeshStandardMaterial({ color: backCols[i], roughness: 0.88 }));
      box(14.6, 0.4, 10.5, x, h + 0.2, 78, dark, false);
      for (let f = 0; f < 5; f++) for (let w = 0; w < 4; w++) box(1.5, 1.2, 0.06, x - 4.6 + w * 3.0, 3 + f * 2.2, 72.9, glass, false);
      for (let b = 0; b < 2; b++) box(4.0, 0.12, 1.2, x - 3 + b * 6, 6.3 + b * 4.2, 72.0, terra, false);
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 1.4, 12), steel); tank.position.set(x + 3.6, h + 0.9, 76); s.add(tank);
    }
    for (const [x, z, h, c] of [[-26, 34, 16, 0x9c8270], [26, 38, 18, 0x7d8d88], [-34, 52, 21, 0xb0a18e], [34, 54, 22, 0x8a7c6d]]) {
      box(12, h, 12, x, h / 2, z, new THREE.MeshStandardMaterial({ color: c, roughness: 0.88 }));
      box(12.6, 0.35, 12.6, x, h + 0.2, z, dark, false);
      for (let f = 0; f < 6; f++) for (let w = 0; w < 4; w++) box(1.4, 1.15, 0.06, x - 4.4 + w * 2.9, 3.2 + f * 2.4, z - 6.04, glass, false);
      for (let b = 0; b < 2; b++) box(4.0, 0.12, 1.2, x - 3.4 + b * 6.6, 6.4 + b * 4.6, z - 6.5, terra, false);
    }
    // low shop arcade at both sides of the plaza
    for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
      const x = side * 19, z = 20 + i * 7, c = [0xa77a5d, 0x789299, 0xc1a27c][(i + (side > 0 ? 1 : 0)) % 3];
      box(7, 4.2, 6, x, 2.1, z, new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }));
      box(7.4, 0.2, 6.4, x, 4.35, z, dark, false);
      box(6.4, 0.5, 0.2, x, 3.45, z - 3.02, i % 2 ? terra : steel, false);
      for (let w = 0; w < 2; w++) box(2.0, 1.5, 0.06, x - 2.2 + w * 4.4, 2.0, z - 3.04, glass, false);
      const shopSign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.45), new THREE.MeshStandardMaterial({ map: textBoard([{ text: i % 2 ? '花店 · FLOWERS' : '茶餐厅 · CAFE', size: 38, color: '#f6f0e0', weight: 700 }], 512, 140, i % 2 ? '#5a7a58' : '#7d4c3c'), roughness: 0.6 }));
      shopSign.position.set(x, 3.85, z - 3.05); s.add(shopSign);
    }
    // bus stop / depot and a billboard so the background is not a flat row
    box(16, 0.3, 8, -30, 4.6, 44, steel, false);
    for (const x of [-37, -30, -23]) for (const z of [41, 47]) box(0.2, 4.4, 0.2, x, 2.2, z, steel);
    for (let i = 0; i < 2; i++) { box(2.8, 2.8, 8, -33 + i * 6, 1.5, 44, new THREE.MeshStandardMaterial({ color: i ? 0xd8d3c2 : 0x5b7d88, roughness: 0.5 })); for (let w = 0; w < 4; w++) box(2.5, 0.9, 0.06, -33 + i * 6, 2.1, 40.4 + w * 1.9, glass, false); }
    box(0.3, 6.5, 0.3, -16, 3.2, 52, steel);
    const bill = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.6), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '花地湾花市', size: 64, color: '#f4f0e2', weight: 700 }, { text: 'HUADI FLOWER MARKET', size: 20, color: '#c8d8ce' }], 768, 380, '#486b59'), roughness: 0.6 }));
    bill.position.set(-16, 5.2, 51.8); bill.rotation.y = Math.PI; s.add(bill);
    // closer, brighter NPCs; walkers cross the plaza left-right
    for (let i = 0; i < 12; i++) {
      const q = new Character(outfitFor(i % 3 === 0 ? 'tourist' : 'passenger', 70 + i), 7);
      q.position.set([-4, 3, -7, 5, -10, 8, -5, 6, -2, 9, -8, 2][i], 0, [12, 15, 18, 22, 26, 30, 34, 38, 20, 28, 36, 24][i]);
      q.userData.baseX = q.position.x;
      q.activity = i % 4 === 0 ? 'talk' : i % 5 === 0 ? 'idle' : i % 6 === 0 ? 'phone' : 'walk';
      q.rotation.y = Math.PI;
      q.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); s.add(q); this.people.push(q);
    }
    this.collision.addSegment(-14, -21.8, 14, -21.8);
    this.collision.addSegment(-14, -21.8, -14, 8); this.collision.addSegment(14, -21.8, 14, 8);
    this.collision.addSegment(-30, 8, -30, 48); this.collision.addSegment(30, 8, 30, 48);
    this.collision.addSegment(-30, 48, 30, 48);
    progress(1); this.state = 'ready';
  }

  private groundTex() {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
    g.fillStyle = '#c9c4b8'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 64) for (let x = 0; x < 256; x += 64) { g.fillStyle = (x + y) % 128 ? '#d2ccbf' : '#c1bbaf'; g.fillRect(x + 2, y + 2, 60, 60); g.strokeStyle = 'rgba(80,78,72,.25)'; g.strokeRect(x + 1, y + 1, 62, 62); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(4, 4); return t;
  }

  enter() {
    const { player, ui, engine } = this.ctx;
    player.collision = this.collision; player.bounds = null; player.opts.eyeHeight = 1.6;
    this.prevWalk = player.opts.walkSpeed; this.prevRun = player.opts.runSpeed; this.prevEye = player.opts.eyeHeight;
    player.opts.walkSpeed = 3.0; player.opts.runSpeed = 6.0; player.heightAt = () => 0;
    if (this.startAt === 'street') player.teleport(0, 16, Math.PI, 0); else player.teleport(0, -16, Math.PI, 0);
    player.position.y = 0;
    this.zone = this.startAt === 'street' ? 'street' : 'platform';
    ui.showHud(true, 'walk'); this.setZone();
    ui.toast('西塱站 · 地面终点站：一直向前出站', 'info', 5000);
    engine.setCityPost(true); engine.setExposure(1.04);
    engine.setGrade({ saturation: 1.04, contrast: 1.06, vignette: 0.12, tint: [1, 1, 1] });
    engine.setLook({ toneMapping: THREE.ACESFilmicToneMapping, exposure: 1.04, bloom: { strength: 0.04, radius: 0.4, threshold: 1.2 } });
    const kioskAt = (this as any).kioskAt as THREE.Vector3 | undefined;
    if (kioskAt) this.ctx.interactor.add({ id: 'metro-entrance', kind: 'info', position: kioskAt, radius: 4.5, needsFacing: false, label: () => '进站 · 西塱站', onActivate: () => { player.teleport(0, 9.5, Math.PI, 0); player.position.y = 0; ui.toast('西塱站 · 站厅入口', 'ok', 2200); } });
    this.state = 'ready';
  }

  private setZone() {
    const l: Record<string, { zh: string; en: string }> = {
      platform: { zh: '西塱站 · 站台', en: 'Xilang · Platform' },
      concourse: { zh: '西塱站 · 站厅', en: 'Xilang · Concourse' },
      street: { zh: '西塱站 · 街面', en: 'Xilang · Street' },
    };
    this.ctx.ui.setLocation({ zh: '西塱站 · 连续世界', en: 'Xilang · continuous world' }, l[this.zone]);
  }

  update(dt: number, time: number) {
    this.ctx.player.update(dt);
    const z = this.ctx.player.position.z;
    const next = z < -6 ? 'platform' : z < 8 ? 'concourse' : 'street';
    if (next !== this.zone) { this.zone = next; this.setZone(); }
    const near = Math.abs(z - 0.5) < 4;
    this.flaps.forEach((f) => { const t = near ? f.dir * 1.3 : 0; f.pivot.rotation.y += (t - f.pivot.rotation.y) * Math.min(1, dt * 7); });
    this.people.forEach((p, i) => {
      p.stride = (p.stride ?? 0) + dt * 0.8; p.update(dt);
      if (p.activity === 'walk' && p.position.z > 8) {
        const base = (p.userData.baseX as number) ?? p.position.x;
        p.position.x = base + Math.sin(time * 0.32 + i) * 3.2;
        p.rotation.y = Math.cos(time * 0.32 + i) > 0 ? Math.PI / 2 : -Math.PI / 2;
      }
    });
  }

  leave() { this.ctx.engine.setCityPost(false); this.ctx.player.opts.walkSpeed = this.prevWalk; this.ctx.player.opts.runSpeed = this.prevRun; this.ctx.player.opts.eyeHeight = this.prevEye; }
  dispose() { disposeObject(this.scene); }
}
