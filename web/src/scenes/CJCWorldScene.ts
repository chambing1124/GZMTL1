import * as THREE from 'three';
import type { GameScene, SceneContext, SceneParams, ProgressFn } from './types';
import { CollisionWorld } from '../core/Collision';
import { disposeObject } from '../core/Assets';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Character, outfitFor } from '../world/character';
import { buildCJCCompoundLOD, type LODFloor } from '../world/chenjiaciLOD';
import { textBoard } from '../world/markers';

/** CJC continuous-world pilot: platform -> concourse -> street in one scene, no scene switches. */
export default class CJCWorldScene implements GameScene<'world'> {
  readonly id = 'world' as const;
  readonly scene = new THREE.Scene();
  readonly collision = new CollisionWorld();
  state: 'loading' | 'ready' | 'failed' | 'used' | 'discarded' = 'loading';
  private ctx!: SceneContext;
  private people: Character[] = [];
  private t = 0;
  private startAt: 'platform' | 'street' = 'platform';
  private zone = 'platform';
  private exposureBase = 0.93;
  private exposure = 0.93;
  private prevWalk = 1.6;
  private prevRun = 3.2;
  private prevEye = 1.6;
  private gateFlaps: { pivot: THREE.Group; dir: number }[] = [];
  private trainDoors: { obj: THREE.Object3D; base: number }[] = [];
  private gatesOpen = false;
  private trainOpen = false;
  private trainExterior: THREE.Object3D[] = [];
  private psdDoors: { obj: THREE.Object3D; base: number; dir: number }[] = [];
  private realCarDoors: { obj: THREE.Object3D; base: number; dir: number }[] = [];
  private carDoorsOpen = false;
  private tunnelLights: THREE.Object3D[] = [];
  private tunnelRibs: THREE.Object3D[] = [];
  private carDoors: { obj: THREE.Object3D; base: number; dir: number }[] = [];
  private inTrain = false;
  private cjcFloors: LODFloor[] = [];

  constructor(ctx: SceneContext) { this.ctx = ctx; }

  async load(p: SceneParams['world'], progress: ProgressFn) {
    this.startAt = p.start ?? 'platform';
    const s = this.scene;

    s.background = new THREE.Color(0xbcd6e2);
    s.fog = new THREE.Fog(0xc5dbe2, 55, 150);
    const floorCanvas = document.createElement('canvas'); floorCanvas.width = floorCanvas.height = 256; const fc = floorCanvas.getContext('2d')!;
    fc.fillStyle = '#c9c6bc'; fc.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 64) for (let x = 0; x < 256; x += 64) { fc.fillStyle = (x + y) % 128 ? '#d2cfc5' : '#c3c0b6'; fc.fillRect(x + 2, y + 2, 60, 60); fc.strokeStyle = 'rgba(80,78,72,.28)'; fc.strokeRect(x + 1, y + 1, 62, 62); }
    const floorTex = new THREE.CanvasTexture(floorCanvas); floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.colorSpace = THREE.SRGBColorSpace; floorTex.repeat.set(4, 4);
    const concrete = new THREE.MeshStandardMaterial({ color: 0x8e8b80, roughness: 0.9, map: floorTex });
    const terrazzo = new THREE.MeshStandardMaterial({ color: 0xc8c4ba, roughness: 0.75, map: floorTex });
    const wall = new THREE.MeshStandardMaterial({ color: 0x8f8a7e, roughness: 0.9, map: floorTex });
    const steel = new THREE.MeshStandardMaterial({ color: 0x9da6a5, roughness: 0.35, metalness: 0.7 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x3d4144, roughness: 0.8 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x9fc5cf, roughness: 0.08, transparent: true, opacity: 0.3, transmission: 0.4 });
    const yellow = new THREE.MeshStandardMaterial({ color: 0xe1b84a, roughness: 0.65 });
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, cast = true) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; s.add(o); return o;
    };
    const addLight = (x: number, y: number, z: number, color = 0xfff0d8, intensity = 14, dist = 18) => {
      const l = new THREE.PointLight(color, intensity, dist, 1.7); l.position.set(x, y, z); s.add(l);
    };

    // ---------------- platform (y=-10) ----------------
    box(28, 0.35, 13, 0, -10.18, -16.5, terrazzo);
    for (const z of [-22, -11]) box(28, 0.45, 0.5, 0, -9.95, z, yellow);
    for (const x of [-13.4, 13.4]) box(0.35, 4.2, 13, x, -8.0, -16.5, wall);
    box(28, 0.3, 13, 0, -5.8, -16.5, concrete);
    for (const z of [-21, -17, -13]) for (const x of [-8, 8]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 4.0, 14), new THREE.MeshStandardMaterial({ color: 0xd8d5cb, roughness: 0.82 }));
      col.position.set(x, -7.9, z); col.castShadow = true; s.add(col);
    }
    for (const x of [-13.2, 13.2]) box(0.12, 1.4, 12, x, -8.9, -16.5, new THREE.MeshStandardMaterial({ color: 0x426178, roughness: 0.6 }), false);
    // ceiling light strips and platform sign
    for (const z of [-21, -18, -15, -12]) box(24, 0.06, 0.18, 0, -6.0, z, new THREE.MeshStandardMaterial({ color: 0xfff2dc, emissive: 0xffe4b8, emissiveIntensity: 1.2 }), false);
    const platSign = new THREE.Mesh(new THREE.PlaneGeometry(7, 0.8), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '陈家祠站 · 1号线', size: 72, color: '#eef0e9', weight: 700 }, { text: 'CHEN CLAN ACADEMY · LINE 1', size: 24, color: '#b9c2c3' }], 1024, 200, '#27343d'), roughness: 0.7 }));
    platSign.position.set(0, -6.45, -22.6); s.add(platSign);
    // wall panels, benches and a small concourse kiosk give the platform a human scale
    for (const x of [-13.15, 13.15]) {
      // continuous lower wainscot + framed porcelain panels, so the side wall is never a white void
      box(0.18, 1.25, 12.2, x, -9.25, -16.5, new THREE.MeshStandardMaterial({ color: 0x3e5d6b, roughness: 0.55 }), false);
      box(0.24, 0.08, 12.2, x, -8.6, -16.5, steel, false);
      for (const z of [-20.6, -16.6, -12.6]) {
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.8), new THREE.MeshStandardMaterial({ color: z === -16.6 ? 0x6f8f9d : 0xd6cbb8, roughness: 0.8, side: THREE.DoubleSide }));
        panel.position.set(x + (x < 0 ? 0.22 : -0.22), -7.55, z); panel.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; s.add(panel);
        for (const dz of [-1.88, 1.88]) box(0.12, 2.0, 0.08, x, -7.55, z + dz, steel, false);
      }
    }
    for (const x of [-13.05, 13.05]) {
      box(0.1, 0.28, 12.2, x, -6.55, -16.5, new THREE.MeshStandardMaterial({ color: 0x3f6376, roughness: 0.55 }), false);
      const line = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.0), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '1号线 LINE 1', size: 54, color: '#eef1e9', weight: 700 }], 512, 160, '#2d4a56'), roughness: 0.6, side: THREE.DoubleSide }));
      line.position.set(x + (x < 0 ? 0.25 : -0.25), -6.35, -18.5); line.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; s.add(line);
    }
    // suspended wayfinding boards
    for (const z of [-19, -14]) {
      box(3.6, 0.06, 0.9, 0, -6.18, z, new THREE.MeshStandardMaterial({ color: 0x2f4650, roughness: 0.5 }), false);
      const b = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.8), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '出站 / 站厅', size: 62, color: '#f1f0e8', weight: 700 }, { text: 'EXIT / CONCOURSE', size: 20, color: '#c2d0cf' }], 768, 200, '#2c4149'), roughness: 0.5 }));
      b.position.set(0, -6.25, z - 0.46); s.add(b);
    }
    // coffered ceiling beams and light coves
    for (const z of [-21, -18, -15, -12]) {
      box(27.2, 0.18, 0.28, 0, -6.08, z, new THREE.MeshStandardMaterial({ color: 0x8d877a, roughness: 0.75 }), false);
      box(26.2, 0.05, 0.1, 0, -5.98, z, new THREE.MeshStandardMaterial({ color: 0xfff2dc, emissive: 0xffe4b8, emissiveIntensity: 1.4 }), false);
    }
    for (const x of [-9, 9]) for (const z of [-19.5, -13.5]) {
      box(2.8, 0.16, 0.6, x, -9.3, z, new THREE.MeshStandardMaterial({ color: 0xa77d5b, roughness: 0.75 }));
      for (const bx of [-0.9, 0.9]) box(0.12, 0.6, 0.5, x + bx, -9.7, z, steel, false);
    }
    // closer seating, inside the opening view
    for (const x of [-5.2, 5.2]) {
      box(2.6, 0.14, 0.65, x, -9.38, -12.8, new THREE.MeshStandardMaterial({ color: 0x9d7a58, roughness: 0.75 }));
      box(2.6, 0.7, 0.14, x, -9.0, -13.15, new THREE.MeshStandardMaterial({ color: 0x9d7a58, roughness: 0.75 }));
      for (const bx of [-1.0, 1.0]) box(0.1, 0.5, 0.5, x + bx, -9.72, -12.8, steel, false);
    }
    // platform seating in view
    for (const x of [-7.5, 7.5]) {
      box(3.0, 0.16, 0.7, x, -9.35, -16.2, new THREE.MeshStandardMaterial({ color: 0x9d7a58, roughness: 0.75 }));
      box(3.0, 0.8, 0.16, x, -8.9, -16.6, new THREE.MeshStandardMaterial({ color: 0x9d7a58, roughness: 0.75 }));
      for (const bx of [-1.15, 1.15]) box(0.12, 0.55, 0.55, x + bx, -9.7, -16.2, steel, false);
    }
    box(0.7, 1.0, 0.7, 10.6, -8.8, -16.0, new THREE.MeshStandardMaterial({ color: 0x4d6f78, roughness: 0.6 }));
    // concourse kiosk
    box(5.0, 1.1, 2.0, 8.5, -4.65, 4.0, new THREE.MeshStandardMaterial({ color: 0xd9b98f, roughness: 0.7 }));
    box(5.4, 0.18, 2.3, 8.5, -3.95, 4.0, new THREE.MeshStandardMaterial({ color: 0x5d7f86, roughness: 0.5 }));
    for (let i = 0; i < 4; i++) box(0.9, 0.18, 0.8, 6.8 + i * 1.1, -4.5, 3.3, new THREE.MeshStandardMaterial({ color: [0xd98f86, 0xe4c36b, 0x9bc7aa, 0xb9a7d4][i], roughness: 0.65 }));
    const kioskSign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.55), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '站厅便利店 · MART', size: 52, color: '#e9efe9', weight: 700 }], 768, 160, '#314b53'), roughness: 0.6 }));
    kioskSign.position.set(8.5, -3.55, 5.02); s.add(kioskSign);
    // close the under-concourse void: from the platform eye level the opening must not reveal sky
    box(28, 4.9, 0.35, 0, -7.75, -1.95, new THREE.MeshStandardMaterial({ color: 0x8b877c, roughness: 0.92, map: floorTex }));
    box(7.4, 0.5, 0.45, 0, -5.0, -1.9, new THREE.MeshStandardMaterial({ color: 0x5a5b56, roughness: 0.8 }), false);
    // dark full-width plinth hides the white wall base across the platform end
    box(28, 1.7, 0.35, 0, -9.15, -1.30, new THREE.MeshStandardMaterial({ color: 0x4b5653, roughness: 0.75 }), false);
    box(28, 0.1, 0.4, 0, -8.3, -1.30, steel, false);
    // full-width tiled backer for the under-concourse wall
    const back = new THREE.Mesh(new THREE.PlaneGeometry(27.8, 4.5), new THREE.MeshStandardMaterial({ color: 0x6d7a73, roughness: 0.9, map: floorTex }));
    back.position.set(0, -7.75, -2.18); back.rotation.y = Math.PI; s.add(back);
    // under-concourse wall graphics / route map
    for (const x of [-8.2, 8.2]) {
      const info = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 2.0), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '广州地铁 1号线', size: 54, color: '#f2efe4', weight: 700 }, { text: '陈家祠 → 西门口 → 公园前', size: 26, color: '#c9d4d0' }, { text: 'LINE 1 · CHEN CLAN ACADEMY', size: 20, color: '#9fb2b0' }], 768, 320, '#294a57'), roughness: 0.65 }));
      info.position.set(x, -7.4, -2.16); info.rotation.y = Math.PI; s.add(info);
    }
    box(6.2, 0.3, 0.12, 0, -6.35, -2.16, new THREE.MeshStandardMaterial({ color: 0x3f6376, roughness: 0.55 }), false);
    // concourse front wall closes the white void, with tiled cladding, a blue band and a central opening
    const wallTile = new THREE.MeshStandardMaterial({ color: 0x6f7c77, roughness: 0.8, map: floorTex });
    box(10.5, 4.4, 0.4, -9.1, -3.0, -1.6, wallTile);
    box(10.5, 4.4, 0.4, 9.1, -3.0, -1.6, wallTile);
    box(7.7, 1.2, 0.4, 0, -0.4, -1.6, wallTile);
    box(7.7, 0.3, 0.4, 0, -4.9, -1.6, steel, false);
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.7), new THREE.MeshStandardMaterial({ color: i % 2 ? 0x7e9aa1 : 0xc9c0ae, roughness: 0.8 }));
        p.position.set(sx * (5.2 + i * 2.25), -2.6, -1.79); p.rotation.y = Math.PI; s.add(p);
      }
      box(4.2, 0.36, 0.12, sx * 9.2, -4.45, -1.35, new THREE.MeshStandardMaterial({ color: 0x3f6376, roughness: 0.55 }), false);
    }
    const hallSign = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 0.9), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '陈家祠站 · 站厅层', size: 76, color: '#f4f2e8', weight: 700 }, { text: 'CHEN CLAN ACADEMY · CONCOURSE', size: 22, color: '#c8d4d2' }], 1024, 220, '#294a57'), roughness: 0.6 }));
    hallSign.position.set(0, -1.55, -1.79); hallSign.rotation.y = Math.PI; s.add(hallSign);
    // closer columns and side advertising panels
    for (const z of [-15, -11]) for (const x of [-5.2, 5.2]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 4.0, 14), new THREE.MeshStandardMaterial({ color: 0xd4d1c7, roughness: 0.82 }));
      col.position.set(x, -7.9, z); s.add(col);
    }
    for (const x of [-13.15, 13.15]) {
      const ad = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.8), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '陈家祠 · 岭南建筑', size: 54, color: '#f1ead8', weight: 700 }, { text: 'CHEN CLAN ACADEMY', size: 20, color: '#c7bca8' }], 768, 240, '#315246'), roughness: 0.6, side: THREE.DoubleSide }));
      ad.position.set(x + (x < 0 ? 0.2 : -0.2), -7.6, -15); ad.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; s.add(ad);
    }
    for (const z of [-22, -18, -14, -11]) for (const x of [-8, 8]) { const l = new THREE.PointLight(0xf4f0e1, 5.5, 13, 1.7); l.position.set(x, -6.3, z); s.add(l); }
    // continuous porcelain wall cladding + framed posters along both sides
    for (const x of [-13.28, 13.28]) {
      for (const z of [-21, -18, -15, -12, -9, -6, -3]) {
        box(0.14, 2.5, 2.6, x, -7.8, z, new THREE.MeshStandardMaterial({ color: z % 2 ? 0xc9c1b1 : 0xd8d0c0, roughness: 0.82 }), false);
        for (const dz of [-1.25, 1.25]) box(0.16, 2.6, 0.06, x, -7.8, z + dz, steel, false);
      }
      for (const z of [-19.5, -14.5, -9.5, -4.5]) {
        const poster = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.35), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '陈家祠', size: 58, color: '#f4f0e2', weight: 700, font: "'KaiTi','STKaiti',serif" }, { text: '岭南建筑 · 1号线', size: 18, color: '#d9c49b' }], 512, 320, '#2f4f4b'), roughness: 0.65, side: THREE.DoubleSide }));
        poster.position.set(x + (x < 0 ? 0.08 : -0.08), -7.65, z); poster.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; s.add(poster);
      }
      box(0.1, 0.2, 13.5, x, -9.05, -16.5, steel, false);
    }
    // full-height wall backers so no white plaster shows between panels
    for (const x of [-13.36, 13.36]) {
      const back = new THREE.Mesh(new THREE.PlaneGeometry(13.2, 3.9), new THREE.MeshStandardMaterial({ color: 0x6f7f78, roughness: 0.9, map: floorTex, side: THREE.DoubleSide }));
      back.position.set(x, -7.8, -16.5); back.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; s.add(back);
    }
    // continuous ceiling light coves above both platform walls
    for (const x of [-10.2, 10.2]) box(0.12, 0.08, 12.4, x, -6.05, -16.5, new THREE.MeshStandardMaterial({ color: 0xfff1d5, emissive: 0xffdfb0, emissiveIntensity: 1.2 }), false);
    // track edges only: the pilot keeps the platform aisle clear
    for (const z of [-22.4, -10.6]) box(0.18, 0.06, 28, 0, -9.88, z, steel, false);

    // track tunnel: a train waits behind the platform screen, visible through the open portal
    box(28, 0.9, 0.35, 0, -5.65, -23.3, wall);
    for (const x of [-12.1, 12.1]) box(3.8, 4.2, 0.35, x, -7.9, -23.3, wall);
    box(20.4, 3.2, 0.25, 0, -8.7, -23.05, new THREE.MeshStandardMaterial({ color: 0x2d3437, roughness: 0.95 }), false);
    const train = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(22, 3.0, 2.8), new THREE.MeshStandardMaterial({ color: 0xe3e2d8, roughness: 0.4, metalness: 0.2 }));
    body.position.set(0, -8.0, 0); train.add(body);
    const trainWindow = new THREE.MeshStandardMaterial({ color: 0x1d2c35, roughness: 0.2, metalness: 0.5 });
    for (let i = -4; i <= 4; i++) { const w = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 0.08), trainWindow); w.position.set(i * 2.2, -7.7, 1.43); train.add(w); }
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(22, 0.16, 0.05), new THREE.MeshStandardMaterial({ color: 0xc5a34b, roughness: 0.5 })); stripe.position.set(0, -8.75, 1.44); train.add(stripe);
    train.position.set(0, 0, -25.0); s.add(train); this.trainExterior.push(train);
    try {
      const tg = await this.ctx.assets.gltf('/assets/export/kit/SM_Train_L1.glb');
      const glb = tg.scene.clone(true);
      glb.position.set(0, -10.7, -24.6);
      glb.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
        if (/^DOOR_C/.test(o.name)) this.trainDoors.push({ obj: o, base: o.position.z });
      });
      s.add(glb); this.trainExterior.push(glb);
    } catch { /* the simple train body above is the fallback */ }
    // Guangzhou Line 1 style car interior: blue floor, white walls, silver benches, yellow grab handles
    const carFloor = new THREE.MeshStandardMaterial({ color: 0x5f7297, roughness: 0.82 });
    const carWhite = new THREE.MeshStandardMaterial({ color: 0xe8eae5, roughness: 0.55, metalness: 0.05 });
    const brushCanvas = document.createElement('canvas'); brushCanvas.width = 256; brushCanvas.height = 64; const bc = brushCanvas.getContext('2d')!;
    bc.fillStyle = '#b8bdba'; bc.fillRect(0, 0, 256, 64);
    for (let i = 0; i < 400; i++) { bc.strokeStyle = 'rgba(' + (150 + Math.random() * 80) + ',' + (155 + Math.random() * 75) + ',' + (155 + Math.random() * 70) + ',.35)'; bc.beginPath(); bc.moveTo(0, Math.random() * 64); bc.lineTo(256, Math.random() * 64); bc.stroke(); }
    const brushTex = new THREE.CanvasTexture(brushCanvas); brushTex.wrapS = brushTex.wrapT = THREE.RepeatWrapping; brushTex.repeat.set(2, 3); brushTex.colorSpace = THREE.SRGBColorSpace;
    const carSilver = new THREE.MeshStandardMaterial({ color: 0xc4c9c6, map: brushTex, roughness: 0.3, metalness: 0.65 });
    const carOrange = new THREE.MeshStandardMaterial({ color: 0xc96235, roughness: 0.6 });
    const carGlass = new THREE.MeshPhysicalMaterial({ color: 0xbcd9e2, roughness: 0.05, metalness: 0.0, transparent: true, opacity: 0.24, transmission: 0.55, side: THREE.DoubleSide });
    box(3.0, 0.18, 14.0, 0, -10.0, -27.0, carFloor);
    box(0.9, 0.04, 12.6, 0, -9.9, -27.0, new THREE.MeshStandardMaterial({ color: 0x9aa3a4, roughness: 0.6 }), false);
    for (const x of [-1.5, 1.5]) {
      box(0.12, 0.9, 14.0, x, -9.45, -27.0, carWhite);
      box(0.12, 0.55, 14.0, x, -7.62, -27.0, carWhite);
      box(0.13, 0.12, 14.0, x, -9.0, -27.0, carOrange, false);
      for (const z of [-31.2, -29.2, -27.2, -25.2, -23.2]) {
        box(0.06, 1.0, 1.65, x, -8.15, z, carGlass, false);
        box(0.1, 1.1, 0.06, x, -8.15, z - 0.85, carWhite, false);
        const ad = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.7), new THREE.MeshBasicMaterial({ map: textBoard([{ text: z === -27.2 ? '绿色出行' : '广州地铁', size: 42, color: '#f7f4e9', weight: 700 }, { text: z === -27.2 ? 'GREEN TRAVEL' : 'GUANGZHOU METRO', size: 16, color: '#e6e1cf' }], 512, 220, z === -27.2 ? '#5f9d58' : '#b99a4e') }));
        ad.position.set(x < 0 ? x + 0.08 : x - 0.08, -7.85, z); ad.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; s.add(ad);
      }
    }
    box(3.1, 0.15, 14.0, 0, -7.32, -27.0, carWhite);
    box(0.7, 0.1, 12.5, 0, -7.38, -27.0, new THREE.MeshStandardMaterial({ color: 0xf5f3e8, emissive: 0xfff2cf, emissiveIntensity: 1.0 }), false);
    box(3.0, 2.6, 0.15, 0, -8.7, -32.5, carWhite);
    box(0.55, 2.6, 0.15, -1.22, -8.7, -21.5, carWhite);
    box(0.55, 2.6, 0.15, 1.22, -8.7, -21.5, carWhite);
    box(1.9, 0.5, 0.15, 0, -7.65, -21.5, carWhite);
    box(1.9, 0.08, 0.2, 0, -9.92, -21.5, new THREE.MeshStandardMaterial({ color: 0xc96235, roughness: 0.6 }), false);
    // long opposing benches: seat cushions face the aisle, low silver backs against the walls
    for (const x of [-1.05, 1.05]) {
      box(0.58, 0.12, 11.8, x, -9.40, -27.0, carSilver);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 11.8), carSilver); edge.position.set(x + (x < 0 ? 0.28 : -0.28), -9.32, -27.0); s.add(edge);
      box(0.12, 0.42, 11.8, x < 0 ? -1.40 : 1.40, -8.86, -27.0, carSilver);
      box(0.14, 0.05, 11.8, x < 0 ? -1.40 : 1.40, -8.63, -27.0, carSilver, false);
      box(0.1, 0.1, 11.8, x < 0 ? -1.38 : 1.38, -9.10, -27.0, carOrange, false);
    }
    // a real tunnel outside the windows, so the glass has depth rather than a flat sticker
    const tunnelMat = new THREE.MeshStandardMaterial({ color: 0x3d4a52, roughness: 0.9 });
    for (const x of [-3.1, 3.1]) {
      box(0.2, 3.2, 18.0, x, -8.6, -27.0, tunnelMat, false);
      for (const z of [-33, -30, -27, -24, -21]) { const strip = box(1.2, 0.16, 1.8, x - Math.sign(x) * 0.12, -8.7, z, new THREE.MeshStandardMaterial({ color: 0xdfe9e5, emissive: 0xbfe2d6, emissiveIntensity: 0.6 }), false); this.tunnelLights.push(strip); }
    }
    box(6.3, 0.2, 18.0, 0, -6.95, -27.0, tunnelMat, false);
    box(6.3, 0.2, 18.0, 0, -9.95, -27.0, tunnelMat, false);
    for (let z = -35; z <= -19; z += 3) for (const x of [-3.0, 3.0]) {
      const rib = box(0.14, 3.0, 0.22, x, -8.6, z, new THREE.MeshStandardMaterial({ color: 0x59686d, roughness: 0.7 }), false);
      this.tunnelRibs.push(rib);
    }
    for (const z of [-31, -29, -27, -25, -23]) {
      for (const x of [-0.72, 0.72]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.4, 10), carSilver); pole.position.set(x, -8.8, z); s.add(pole);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.025, 6, 12), new THREE.MeshStandardMaterial({ color: 0xe0b33f, roughness: 0.5 })); ring.position.set(x, -7.8, z); ring.rotation.x = Math.PI / 2; s.add(ring);
      }
    }
    for (const z of [-30.3, -23.7]) for (const x of [-1.48, 1.48]) {
      for (const dz of [-0.62, 0.62]) {
        const leaf = new THREE.Group(); leaf.position.set(x, -8.75, z + dz);
        const panel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.9, 1.1), carGlass); leaf.add(panel);
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.95, 0.07), carWhite); frame.position.z = -0.52; leaf.add(frame);
        const lower = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 1.05), carOrange); lower.position.y = -0.65; leaf.add(lower);
        s.add(leaf); this.carDoors.push({ obj: leaf, base: leaf.position.z, dir: dz < 0 ? -1 : 1 });
      }
    }
    // actual train door leaves from SM_Train_L1.glb at the cabin entrance
    try {
      const tg2 = await this.ctx.assets.gltf('/assets/export/kit/SM_Train_L1.glb');
      for (const [name, sx, dir] of [['DOOR_C4_3_a', -0.72, -1], ['DOOR_C4_3_b', 0.72, 1]] as const) {
        const leafSrc = tg2.scene.getObjectByName(name);
        if (!leafSrc) continue;
        const leaf = leafSrc.clone(true);
        const bb = new THREE.Box3().setFromObject(leaf); const c = bb.getCenter(new THREE.Vector3());
        leaf.position.sub(c);
        const wrap = new THREE.Group(); wrap.position.set(sx, -9.58, -21.46); wrap.add(leaf);
        leaf.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
        s.add(wrap); this.realCarDoors.push({ obj: wrap, base: sx, dir });
      }
    } catch { /* procedural doorway stays as fallback */ }
    for (const z of [-31, -27, -23]) addLight(0, -7.7, z, 0xfff1dc, 4, 8);
    const carSign = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.34), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '下一站 · 西门口', size: 48, color: '#eef2eb', weight: 700 }], 768, 160, '#283e49'), roughness: 0.6 }));
    carSign.position.set(0, -7.6, -24.2); s.add(carSign);
    // detailed rear cab door instead of a blank end wall
    box(1.6, 2.0, 0.12, 0, -8.8, -32.4, carGlass, false);
    for (const x of [-0.85, 0.85]) box(0.1, 2.1, 0.14, x, -8.8, -32.4, carWhite, false);
    box(1.9, 0.16, 0.14, 0, -7.74, -32.4, carWhite, false);
    box(1.9, 0.1, 0.16, 0, -9.85, -32.4, carOrange, false);
    const endMap = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.4), new THREE.MeshBasicMaterial({ map: textBoard([{ text: '陈家祠 → 西门口 → 公园前', size: 30, color: '#f2f3e9', weight: 700 }], 768, 180, '#283e49') }));
    endMap.position.set(0, -7.4, -32.32); s.add(endMap);
    // glass platform screen doors / edge barrier
    for (let i = -6; i <= 6; i++) {
      if (i >= -1 && i <= 1) continue;
      const g = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.25), glass); g.position.set(i * 1.9, -9.1, -23.02); s.add(g);
      box(0.08, 1.35, 0.08, i * 1.9 - 0.9, -9.05, -23.02, steel, false);
    }
    for (const x of [-2.3, 2.3]) box(0.14, 2.0, 0.18, x, -8.1, -23.02, steel, false);
    // real PSD door modules from SM_platform_underground.glb replace the centre of the glass wall
    try {
      const pg = await this.ctx.assets.gltf('/assets/export/kit/SM_platform_underground.glb');
      const src = pg.scene.getObjectByName('PSD_N_Door_3-3');
      if (src) for (const sx of [-1.15, 1.15]) {
        const mod = src.clone(true);
        const bb = new THREE.Box3().setFromObject(mod); const c = bb.getCenter(new THREE.Vector3());
        mod.position.sub(c);
        const wrap = new THREE.Group(); wrap.position.set(sx, -10, -23.0); wrap.add(mod);
        wrap.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
          if (/_L$/.test(o.name) || /_R$/.test(o.name)) this.psdDoors.push({ obj: o, base: o.position.x, dir: /_L$/.test(o.name) ? -1 : 1 });
        });
        s.add(wrap);
      }
      // real escalator geometry from the platform kit, replacing the flat ramps visually
      for (const [name, z, y0] of [['SM_Escalator_Down', -6.0, -10], ['SM_Escalator_Up', 12.0, -5.2]] as const) {
        const src2 = pg.scene.getObjectByName(name);
        if (!src2) continue;
        const mod = src2.clone(true);
        const bb = new THREE.Box3().setFromObject(mod); const c = bb.getCenter(new THREE.Vector3());
        mod.position.sub(c);
        const wrap = new THREE.Group();
        wrap.position.set(0, y0, z); wrap.rotation.y = Math.PI / 2; wrap.scale.set(0.6, 0.78, 2.6);
        wrap.add(mod);
        wrap.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
        s.add(wrap);
      }
    } catch { /* procedural PSD panels stay as fallback */ }
    const endSign = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 0.6), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '往 西塱 / 广州东站', size: 72, color: '#e9e3d4', weight: 700 }, { text: 'TO XILANG / GUANGZHOU EAST', size: 22, color: '#b8b2a5' }], 1024, 180, '#29333a'), roughness: 0.6 }));
    endSign.position.set(0, -5.25, -22.85); s.add(endSign);
    // ceiling coffer grid over the platform
    for (let ix = -2; ix <= 2; ix++) for (let iz = -3; iz <= 1; iz++) {
      const q = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 2.5), new THREE.MeshStandardMaterial({ color: (ix + iz) % 2 ? 0x77736a : 0x8b867b, roughness: 0.9 }));
      q.rotation.x = Math.PI / 2; q.position.set(ix * 5.2, -6.1, -18 + iz * 2.7); s.add(q);
    }
    // tall escalator hall: continuous side walls + high ceiling close all white gaps
    box(28, 0.3, 8.2, 0, -0.85, -6.0, concrete);
    for (const x of [-13.4, 13.4]) {
      box(0.35, 9.2, 8.2, x, -5.35, -6.0, wall);
      for (const z of [-9.2, -6.2, -3.2]) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.6), new THREE.MeshStandardMaterial({ color: z === -6.2 ? 0x6f8b94 : 0xcfc5b3, roughness: 0.8, side: THREE.DoubleSide }));
        p.position.set(x + (x < 0 ? 0.23 : -0.23), -4.0, z); p.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; s.add(p);
      }
      box(0.12, 0.28, 8.0, x, -2.2, -6.0, new THREE.MeshStandardMaterial({ color: 0x3f6376, roughness: 0.55 }), false);
      for (const z of [-9, -6, -3]) addLight(x + (x < 0 ? 1.0 : -1.0), -2.1, z, 0xffe7c6, 5, 9);
    }
    // header from platform ceiling to tall hall, with an escalator opening
    box(9.2, 4.9, 0.35, -8.9, -3.35, -10.05, wall);
    box(9.2, 4.9, 0.35, 8.9, -3.35, -10.05, wall);
    box(5.0, 1.0, 0.35, 0, -1.35, -10.05, wall);
    box(28, 0.12, 0.16, 0, -0.78, -6.0, new THREE.MeshStandardMaterial({ color: 0xffe8c4, emissive: 0xffd9a0, emissiveIntensity: 1.0 }), false);
    // lower escalator + stair up to concourse
    const ramp = (z0: number, z1: number, y0: number, y1: number, w: number, x: number, m: THREE.Material) => {
      const len = z1 - z0; const rise = y1 - y0; const o = box(w, 0.25, Math.hypot(len, rise), x, (y0 + y1) / 2, (z0 + z1) / 2, m, false);
      o.rotation.x = -Math.atan2(rise, len); return o;
    };
    ramp(-10, -2, -10, -5.2, 4.2, 0, dark);
    for (let i = 0; i < 22; i++) { const z = -9.7 + i * 0.35; const y = -10 + (z + 10) / 8 * 4.8; box(4.0, 0.04, 0.28, 0, y + 0.08, z, yellow, false); }
    for (let i = 0; i < 18; i++) { const z = -9.8 + i * 0.46; const y = -10 + (z + 10) / 8 * 4.8; box(4.2, 0.12, 0.4, 0, y - 0.02, z, dark, false); box(4.2, 0.05, 0.06, 0, y + 0.06, z + 0.14, yellow, false); }
    for (const x of [-2.55, 2.55]) {
      box(0.22, 4.7, 8.0, x, -7.55, -6.0, new THREE.MeshStandardMaterial({ color: 0xb8b3a6, roughness: 0.85 }), false);
      for (let i = 0; i < 4; i++) {
        const inner = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.95), new THREE.MeshStandardMaterial({ color: i % 2 ? 0x557484 : 0xd7cec0, roughness: 0.8 }));
        inner.position.set(x + (x < 0 ? 0.13 : -0.13), -8.9 + i * 1.0, -6.0); inner.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; s.add(inner);
      }
      for (let i = 0; i < 4; i++) box(0.26, 0.06, 0.08, x, -9.6 + i * 1.1, -8.5 + i * 2.0, steel, false);
    }
    for (const x of [-2.2, 2.2]) box(0.1, 1.0, 8.7, x, -7.0, -6, glass, false);
    for (const x of [-2.35, 2.35]) { const hr = box(0.14, 0.1, 8.9, x, -6.15, -6, steel, false); hr.rotation.x = -Math.atan2(4.8, 8); }
    // header beam and glass rail at the concourse edge
    box(8.4, 0.35, 0.45, 0, -5.62, -9.8, new THREE.MeshStandardMaterial({ color: 0x6d6a61, roughness: 0.7 }), false);
    box(8.4, 0.12, 0.12, 0, -5.3, -9.75, new THREE.MeshStandardMaterial({ color: 0xffedc9, emissive: 0xffdfae, emissiveIntensity: 1.1 }), false);
    // concourse edge fascia and glass balustrade at the top of the lower escalator
    box(11.2, 0.65, 0.35, -8.4, -4.95, -2.0, wall);
    box(11.2, 0.65, 0.35, 8.4, -4.95, -2.0, wall);
    box(7.0, 0.25, 0.4, 0, -4.8, -2.0, steel, false);
    for (const x of [-6.0, 6.0]) for (const dz of [-1.9, -1.4]) box(0.12, 0.9, 0.12, x, -4.35, dz, steel, false);
    box(28, 0.35, 2.0, 0, -5.2, -3.0, terrazzo);
    // solid floor under the escalator: otherwise the sky shows through beneath the ramp
    box(28, 0.3, 8.2, 0, -10.25, -6.0, terrazzo, false);
    box(28, 0.2, 2.0, 0, -5.4, -9.0, concrete);
    addLight(0, -5.7, -4, 0xffe2b5, 16, 16);
    s.add(new THREE.AmbientLight(0xcfd8dc, 0.26));

    // ---------------- concourse (y=-5.2) ----------------
    box(28, 0.3, 11, 0, -5.35, 3.0, terrazzo);
    for (const x of [-13.4, 13.4]) box(0.35, 4.4, 11, x, -3.2, 3.0, wall);
    box(28, 0.3, 11, 0, -0.9, 3.0, concrete);
    for (const z of [0, 3, 6]) for (const x of [-7, 7]) addLight(x, -1.4, z, 0xfff1dc, 9, 12);
    // fare gates
    for (let i = -3; i <= 3; i++) {
      box(0.45, 1.1, 1.6, i * 2.0, -4.75, 2.0, steel);
      box(0.5, 0.08, 1.65, i * 2.0, -4.18, 2.0, yellow, false);
    }
    // hinged acrylic gate flaps (open as the player approaches)
    for (let i = -3; i <= 2; i++) {
      const cx = i * 2.0 + 1.0;
      for (const dir of [-1, 1]) {
        const pivot = new THREE.Group(); pivot.position.set(cx + dir * 0.78, -4.3, 2.0);
        const flap = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.9, 0.06), new THREE.MeshPhysicalMaterial({ color: 0xb9d8dd, roughness: 0.1, transmission: 0.4, transparent: true, opacity: 0.55 }));
        flap.position.x = -dir * 0.375; pivot.add(flap);
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.05, 0.035), new THREE.MeshStandardMaterial({ color: 0x8fe0c2, emissive: 0x3cbb8c, emissiveIntensity: 0.8 })); led.position.set(0.0, 0.38, 0.05); pivot.add(led);
        s.add(pivot); this.gateFlaps.push({ pivot, dir });
      }
    }
    for (const x of [-10, 10]) {
      box(3.0, 2.2, 0.2, x, -4.2, 7.4, new THREE.MeshStandardMaterial({ color: 0x3f6b86, roughness: 0.5 }));
      addLight(x, -2.8, 5.2, 0xfff1dc, 5, 9);
    }
    // upper escalator to street, through the station pavilion
    ramp(8, 16, -5.2, 0, 4.2, 0, dark);
    for (let i = 0; i < 22; i++) { const z = 8.3 + i * 0.35; const y = -5.2 + (z - 8) / 8 * 5.2; box(4.0, 0.04, 0.28, 0, y + 0.08, z, yellow, false); }
    for (let i = 0; i < 18; i++) { const z = 8.2 + i * 0.46; const y = -5.2 + (z - 8) / 8 * 5.2; box(4.2, 0.12, 0.4, 0, y - 0.02, z, dark, false); box(4.2, 0.05, 0.06, 0, y + 0.06, z + 0.14, yellow, false); }
    for (const x of [-2.2, 2.2]) box(0.1, 1.0, 8.7, x, -2.6, 12, glass, false);
    // solid lower skirts + glass upper balustrade + soffit close the upper ramp sides
    for (const x of [-2.7, 2.7]) {
      box(0.22, 5.2, 8.4, x, -2.6, 12, new THREE.MeshStandardMaterial({ color: 0xb9b1a3, roughness: 0.85 }), false);
      for (const z of [9.5, 12, 14.5]) {
        box(0.26, 1.5, 1.8, x, -1.8, z, new THREE.MeshStandardMaterial({ color: 0x3d4b50, roughness: 0.55 }), false);
        const p = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 1.15), new THREE.MeshStandardMaterial({ map: textBoard([{ text: z === 12 ? '花地大道南' : '西塱站', size: 48, color: '#f4f0df', weight: 700 }, { text: z === 12 ? 'HUADI AVE S' : 'XILANG', size: 18, color: '#cbd7d2' }], 512, 300, '#2f5360'), roughness: 0.6, side: THREE.DoubleSide }));
        p.position.set(x + (x < 0 ? 0.15 : -0.15), -1.8, z); p.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; s.add(p);
      }
      box(0.1, 0.08, 8.2, x, -1.45, 12, steel, false);
      box(0.12, 1.25, 8.4, x, -2.2, 12, glass, false);
      box(0.16, 0.1, 8.6, x, -1.55, 12, steel, false);
    }
    box(5.6, 0.3, 8.4, 0, -5.2, 12, new THREE.MeshStandardMaterial({ color: 0x8f8a7e, roughness: 0.9 }), false);
    for (const x of [-2.25, 2.25]) { const hr = box(0.08, 0.08, 8.4, x, -1.55, 12, steel, false); hr.rotation.x = -Math.atan2(5.2, 8); }
    box(5.4, 0.06, 8.3, 0, -0.55, 12, new THREE.MeshPhysicalMaterial({ color: 0xdbe9e7, roughness: 0.15, transparent: true, opacity: 0.3, transmission: 0.3 }), false);
    for (const z of [9.5, 12, 14.5]) addLight(0, -1.4, z, 0xffe7c4, 5, 7);
    // wall signage
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 0.9), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '陈家祠站 · 站厅', size: 78, color: '#20282c', weight: 700 }, { text: 'CHEN CLAN ACADEMY · CONCOURSE', size: 24, color: '#4d5a60' }], 1024, 200, '#ece9df'), roughness: 0.6 }));
    sign.position.set(0, -2.2, 8.3); s.add(sign);

    // ---------------- street (y=0) ----------------
    const plazaTex = floorTex.clone(); plazaTex.needsUpdate = true; plazaTex.repeat.set(22, 14);
    const plaza = new THREE.Mesh(new THREE.PlaneGeometry(80, 50), new THREE.MeshStandardMaterial({ color: 0xb9b5aa, roughness: 0.9, map: plazaTex })); plaza.rotation.x = -Math.PI / 2; plaza.position.set(0, 0.01, 30); plaza.receiveShadow = true; s.add(plaza);
    // sky + sun
    const sky = new THREE.Mesh(new THREE.SphereGeometry(220, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'varying vec3 vP; void main(){ float h=clamp(normalize(vP).y*.9+.22,0.0,1.0); vec3 c=mix(vec3(.82,.87,.86),vec3(.35,.60,.78),h); gl_FragColor=vec4(c,1.0); }',
    })); s.add(sky);
    const sun = new THREE.DirectionalLight(0xffefd6, 4.0); sun.position.set(-30, 22, 16); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.025; sun.shadow.radius = 2.4; sun.shadow.camera.left = sun.shadow.camera.bottom = -55; sun.shadow.camera.right = sun.shadow.camera.top = 55; sun.shadow.camera.far = 140; sun.target.position.set(0, 0, 30); s.add(sun, sun.target);
    s.add(new THREE.HemisphereLight(0xbcd8e8, 0x6d6459, 0.9));
    const gateFill = new THREE.DirectionalLight(0xfff0dc, 1.0);
    gateFill.position.set(0, 8, 22); gateFill.target.position.set(0, 4, 36); gateFill.castShadow = false;
    s.add(gateFill, gateFill.target);
    const gateLamp = new THREE.PointLight(0xffe6c2, 28, 36, 1.5); gateLamp.position.set(0, 7, 28); s.add(gateLamp);
    // granite paving joints on the forecourt
    const jointMat = new THREE.MeshStandardMaterial({ color: 0x8f8a7d, roughness: 0.95 });
    for (let x = -28; x <= 28; x += 4) box(0.06, 0.012, 30, x, 0.02, 31, jointMat, false);
    for (let z = 18; z <= 46; z += 4) box(56, 0.012, 0.06, 0, 0.02, z, jointMat, false);
    // station pavilion
    const pavLight = new THREE.PointLight(0xffefd8, 22, 18, 1.6); pavLight.position.set(0, 6, 18); s.add(pavLight);
    // open exit portal instead of a floating signboard / door texture
    for (const x of [-4.2, 4.2]) box(0.32, 3.0, 0.32, x, 1.5, 16.0, new THREE.MeshStandardMaterial({ color: 0x6d6a61, roughness: 0.55 }));
    box(8.7, 0.35, 0.35, 0, 3.1, 16.0, new THREE.MeshStandardMaterial({ color: 0x6d6a61, roughness: 0.55 }));
    const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.5), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '出站 · 陈家祠', size: 44, color: '#f5f2e5', weight: 700 }, { text: 'EXIT · CHEN CLAN ACADEMY', size: 18, color: '#cbd8d4' }], 768, 170, '#2f5360'), roughness: 0.6 }));
    exitSign.position.set(0, 2.7, 15.8); s.add(exitSign);
    // Chen Clan Academy: game LOD compound (low draw calls, walkable interiors)
    const compound = buildCJCCompoundLOD();
    compound.group.position.set(0, 0, 36); compound.group.rotation.y = Math.PI; s.add(compound.group);
    for (const w of compound.walls) this.collision.addSegment(-w.ax, 36 - w.az, -w.bx, 36 - w.bz);
    this.cjcFloors = compound.floors.map((f) => ({ x0: -f.x1, x1: -f.x0, z0: 36 - f.z1, z1: 36 - f.z0, h: f.h }));
    // trees
    const leaf = new THREE.MeshStandardMaterial({ color: 0x4f6c4a, roughness: 0.9 }); const trunk = new THREE.MeshStandardMaterial({ color: 0x5d4a3a, roughness: 0.9 });
    for (const [x, z] of [[-14, 24], [14, 24], [-17, 34], [17, 34]]) {
      box(0.7, 5, 0.7, x, 2.5, z, trunk);
      for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.IcosahedronGeometry(2.4, 1), leaf); f.position.set(x + (i - 1.5) * 1.1, 5.2 + (i % 2), z); f.castShadow = true; s.add(f); }
    }
    // people
    for (let i = 0; i < 8; i++) {
      const p = new Character(outfitFor(i % 3 === 0 ? 'tourist' : 'passenger', 40 + i), 7);
      const z = [-18, -14, -1, 3, 20, 24, 28, 32][i];
      const x = [-4, 3, -6, 7, -5, 4, -8, 8][i];
      p.position.set(x, z < 16 ? (z < -2 ? -10 : -5.2) : this.cjcFloorAt(x, z), z);
      p.rotation.y = Math.PI * (0.8 + (i % 3) * 0.15); p.activity = 'walk'; p.speed = 1; p.stride = i;
      p.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); s.add(p); this.people.push(p);
    }
    // street lamps and planters
    for (const [x, z] of [[-10, 26], [10, 30], [-13, 38], [13, 40]]) {
      box(0.16, 4.4, 0.16, x, 2.2, z, steel);
      box(0.5, 0.12, 0.5, x, 4.4, z, new THREE.MeshStandardMaterial({ color: 0xffedc8, emissive: 0xffd69a, emissiveIntensity: 1.1 }), false);
      const l = new THREE.PointLight(0xffe3b8, 9, 13, 1.7); l.position.set(x, 4.1, z); s.add(l);
      for (const dx of [-0.5, 0.5]) box(1.1, 0.5, 1.1, x + dx * 2.4, 0.25, z + 2.2, new THREE.MeshStandardMaterial({ color: 0x9d8d74, roughness: 0.9 }));
    }
    // more street visitors: walkers, idlers, phone users and two talking pairs
    const acts: Array<'walk' | 'idle' | 'phone' | 'talk'> = ['walk', 'idle', 'phone', 'walk', 'idle', 'phone', 'walk'];
    for (let i = 0; i < 7; i++) {
      const q = new Character(outfitFor(i % 2 ? 'tourist' : 'passenger', 70 + i), 7);
      const qx=[-7, 6, -2, 9, -11, 3, 12][i], qz=[23, 26, 31, 34, 30, 32, 34][i];
      q.position.set(qx, this.cjcFloorAt(qx, qz), qz);
      q.rotation.y = Math.PI * (0.3 + (i % 4) * 0.2); q.activity = acts[i]; q.speed = 0.9; q.stride = i * 2;
      q.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); s.add(q); this.people.push(q);
    }
    for (const [x, z, r] of [[-5.2, 27.5, 0.15], [-3.8, 27.5, Math.PI - 0.15], [5.6, 32.0, -0.1], [7.0, 32.0, Math.PI + 0.1]]) {
      const q = new Character(outfitFor(r > 1 ? 'tourist' : 'passenger', 90 + Math.round(x)), 7);
      q.position.set(x, this.cjcFloorAt(x, z), z); q.rotation.y = r; q.activity = 'talk'; q.speed = 0.7; q.stride = x;
      q.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); s.add(q); this.people.push(q);
    }
    // interior docents: distinct outfits, talk gestures, low dais and approach clearance
    const daisMat = new THREE.MeshStandardMaterial({ color: 0x989285, roughness: .95 });
    const g1 = outfitFor('guide', 120);
    const g2 = { ...outfitFor('guide', 121), top: 0x2f6158, trim: 0xe3c98d, cap: 0x2f6158 };
    const g3 = { ...outfitFor('guide', 122), top: 0x334a73, trim: 0xd9c08a, glasses: true };
    const docents: Array<{ x: number; z: number; outfit: any; seed: number }> = [
      { x: -6, z: 44.5, outfit: g1, seed: 12 },
      { x: -6, z: 69.5, outfit: g2, seed: 13 },
      { x: -6, z: 97.5, outfit: g3, seed: 14 },
    ];
    for (const d of docents) {
      const dais = new THREE.Mesh(new THREE.BoxGeometry(1.5, .24, 1.5), daisMat);
      dais.position.set(d.x, .55 + .12, d.z); dais.castShadow = dais.receiveShadow = true; s.add(dais);
      const c = new Character(d.outfit, d.seed);
      c.position.set(d.x, .79, d.z); c.rotation.y = -Math.PI / 2;
      c.activity = 'talk'; c.speed = 0; c.stride = 0;
      c.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      s.add(c); this.people.push(c);
      // low stanchion ring keeps the camera back far enough to see the feet
      const postMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: .8 });
      const ropeMat = new THREE.MeshStandardMaterial({ color: 0x8b2c22, roughness: .7 });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(.11, .9, .11), postMat);
        post.position.set(d.x + sx * 1.9, .55 + .45, d.z + sz * 1.9); post.castShadow = true; s.add(post);
      }
      for (const sz of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(3.9, .055, .055), ropeMat); r.position.set(d.x, .55 + .42, d.z + sz * 1.9); s.add(r); }
      for (const sx of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(.055, .055, 3.9), ropeMat); r.position.set(d.x + sx * 1.9, .55 + .42, d.z); s.add(r); }
      this.collision.addBox(d.x, d.z, 3.8, 3.8);
    }
    // collision walls
    this.collision.addSegment(-14, -22, -14, 16); this.collision.addSegment(14, -22, 14, 16);
    this.collision.addSegment(-14, 16, -30, 16); this.collision.addSegment(14, 16, 30, 16);
    this.collision.addSegment(-30, 16, -30, 48); this.collision.addSegment(30, 16, 30, 48);
    this.collision.addSegment(-2.0, -31.4, 2.0, -31.4);
    progress(1); this.state = 'ready';
  }

  private cjcFloorAt(x: number, z: number) {
    for (const f of this.cjcFloors) if (x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1) return f.h;
    return 0;
  }

  enter() {
    const { player, ui, engine } = this.ctx;
    player.collision = this.collision; player.bounds = null; player.opts.eyeHeight = 1.6;
    player.heightAt = (x, z) => {
      for (const f of this.cjcFloors) if (x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1) return Math.max(0, f.h);
      if (z <= -10) return -10;
      if (z <= -2) return -10 + ((z + 10) / 8) * 4.8;
      if (z <= 8) return -5.2;
      if (z <= 16) return -5.2 + ((z - 8) / 8) * 5.2;
      return 0;
    };
    if (this.startAt === 'street') {
      player.teleport(0, 22, Math.PI, 0);
      player.position.y = 0;
    } else {
      player.teleport(0, -18, Math.PI, 0);
      player.position.y = -10;
    }
    ui.showHud(true, 'walk');
    this.prevWalk = player.opts.walkSpeed; this.prevRun = player.opts.runSpeed; this.prevEye = player.opts.eyeHeight;
    player.opts.walkSpeed = 3.0; player.opts.runSpeed = 6.0;
    this.zone = this.startAt === 'street' ? 'street' : 'platform';
    this.exposure = this.exposureBase;
    engine.setExposure(this.exposure);
    this.setZoneLocation();
    ui.toast('一直向前：站台 → 站厅 → 街面 · 无场景切换', 'info', 7000);
    this.ctx.interactor.add({ id: 'world-fare-gate', kind: 'door', position: new THREE.Vector3(0, -4.6, 2.0), radius: 3.0, label: () => '刷卡通过闸机 · 站厅出口', onActivate: () => { this.gatesOpen = true; ui.toast('闸机已放行：沿箭头出站', 'ok', 2500); } });
    this.ctx.interactor.add({ id: 'world-street-exit', kind: 'door', position: new THREE.Vector3(0, 0, 18.0), radius: 3.2, label: () => '返回 CJC 街区 / 出站', onActivate: async () => {
      const raw = await fetch('/content/stations/CJC.json').then((r) => r.json()).catch(() => null);
      const ex = raw?.exits?.find((e: any) => e.scene && e.status === 'open' && e.spawn) ?? raw?.exits?.[0];
      if (ex?.spawn) await this.ctx.nav.city({ station: 'CJC', exitRef: ex.ref, spawn: ex.spawn });
      else ui.toast('已到街面：陈家祠广场', 'ok', 3000);
    } });
    this.ctx.interactor.add({ id: 'cjc-docent', kind: 'info', position: new THREE.Vector3(-6, 0.79, 44.5), radius: 3.4, label: () => '听讲解 · 陈氏书院', onActivate: () => { ui.toast('陈氏书院：三进两院，前厅—聚贤堂—后座；东厅西厅分列两侧，青云巷与连廊把院落串起来。', 'ok', 9000); } });
    this.ctx.interactor.add({ id: 'cjc-docent-middle', kind: 'info', position: new THREE.Vector3(-6, 0.79, 69.5), radius: 3.4, label: () => '听讲解 · 聚贤堂', onActivate: () => { ui.toast('聚贤堂：陈氏书院中进正厅。抬头看陶塑脊饰，梁架用木雕，墙基与栏杆用石雕，山墙和墀头用砖雕。', 'ok', 9000); } });
    this.ctx.interactor.add({ id: 'cjc-docent-rear', kind: 'info', position: new THREE.Vector3(-6, 0.79, 97.5), radius: 3.4, label: () => '听讲解 · 后座', onActivate: () => { ui.toast('后座：书院祭祀与家族教育空间。后进比前厅更高，正中供奉祖先，两侧房间用于藏书与讲学。', 'ok', 9000); } });
    this.ctx.interactor.add({ id: 'world-train', kind: 'door', position: new THREE.Vector3(0, -9.5, -21.2), radius: 3.0, label: () => '开启车门 / 走进车厢', onActivate: () => {
      this.trainOpen = true; this.carDoorsOpen = true;
      ui.toast('车门已开：直接向前走进车厢', 'ok', 3000);
    } });
    engine.setCityPost(true);
    engine.setGrade({ saturation: 1.02, contrast: 1.08, vignette: 0.16, tint: [1.0, 1.0, 1.0] });
    engine.setLook({ toneMapping: THREE.ACESFilmicToneMapping, exposure: 0.95, bloom: { strength: 0.05, radius: 0.4, threshold: 1.2 } });
    this.state = 'ready';
  }

  update(dt: number, time: number) {
    this.t += dt;
    this.ctx.player.update(dt);
    const pz = this.ctx.player.position.z;
    this.inTrain = pz < -22.0;
    this.trainExterior.forEach((o) => { o.visible = !this.inTrain; });
    const nextZone = pz < -10 ? 'platform' : pz < 8 ? 'concourse' : pz < 16 ? 'ramp' : 'street';
    const targetExp = this.exposureBase + Math.max(0, Math.min(1, (pz + 10) / 26)) * 0.14;
    this.exposure += (targetExp - this.exposure) * Math.min(1, dt * 1.2);
    this.ctx.engine.setExposure(this.exposure);
    if (nextZone !== this.zone && nextZone !== 'ramp') { this.zone = nextZone; this.setZoneLocation(); }
    const near = Math.abs(pz - 2.0) < 5.0;
    this.gateFlaps.forEach((f) => { const target = (near || this.gatesOpen) ? f.dir * 1.35 : 0; f.pivot.rotation.y += (target - f.pivot.rotation.y) * Math.min(1, dt * 7); });
    this.trainDoors.forEach((d) => { const target = this.trainOpen ? d.base + 0.9 : d.base; d.obj.position.z += (target - d.obj.position.z) * Math.min(1, dt * 4); });
    this.carDoors.forEach((d) => { const target = this.carDoorsOpen ? d.base + d.dir * 0.8 : d.base; d.obj.position.z += (target - d.obj.position.z) * Math.min(1, dt * 5); });
    const psdOpen = this.carDoorsOpen || (pz < -18.0 && pz > -24.0);
    this.psdDoors.forEach((d) => { const target = psdOpen ? d.base + d.dir * 0.45 : d.base; d.obj.position.x += (target - d.obj.position.x) * Math.min(1, dt * 5); });
    this.realCarDoors.forEach((d) => { const target = this.carDoorsOpen ? d.base + d.dir * 0.66 : d.base; d.obj.position.x += (target - d.obj.position.x) * Math.min(1, dt * 5); });
    this.tunnelLights.forEach((l) => { l.position.z += dt * 5.5; if (l.position.z > -18) l.position.z = -36; });
    this.tunnelRibs.forEach((r) => { r.position.z += dt * 5.5; if (r.position.z > -18) r.position.z = -36; });
    this.people.forEach((p, i) => {
      p.stride = (p.stride ?? 0) + dt * 0.8; p.update(dt);
      if (p.activity === 'walk' && p.position.y === 0 && p.position.z > 16) {
        p.position.z += dt * (0.32 + (i % 3) * 0.08);
        p.rotation.y = Math.PI;
        if (p.position.z > 43) p.position.z = 20 + (i % 4) * 2;
      }
    });
  }

  private setZoneLocation() {
    const labels: Record<string, { zh: string; en: string }> = {
      platform: { zh: '陈家祠站 · 站台', en: 'Chen Clan Academy · Platform' },
      concourse: { zh: '陈家祠站 · 站厅', en: 'Chen Clan Academy · Concourse' },
      street: { zh: '陈家祠站 · 街面', en: 'Chen Clan Academy · Street' },
    };
    const l = labels[this.zone] ?? labels.platform;
    this.ctx.ui.setLocation({ zh: '陈家祠站 · 连续世界', en: 'Chen Clan Academy · continuous world' }, l);
  }

  leave() {
    this.ctx.engine.setCityPost(false);
    this.ctx.player.opts.walkSpeed = this.prevWalk;
    this.ctx.player.opts.runSpeed = this.prevRun;
    this.ctx.player.opts.eyeHeight = this.prevEye;
  }
  dispose() { disposeObject(this.scene); }
}
