import * as THREE from 'three';
import { swallow } from '../core/log';
import type { GameScene, SceneContext, SceneParams, ProgressFn } from './types';
import { CollisionWorld } from '../core/Collision';
import { disposeObject } from '../core/Assets';
import { Character, outfitFor } from '../world/character';
import { textBoard } from '../world/markers';
import { CityScene } from './CityScene';
import { ConcourseScene } from './ConcourseScene';
import { RideScene } from './RideScene';

/** CJC StationWorld: real OSM city + one ground-level station hall in the same Scene. */
export default class CJCStationWorld implements GameScene<'stationworld'> {
  readonly id = 'stationworld' as const;
  readonly scene = new THREE.Scene();
  collision = new CollisionWorld(8);
  state: 'loading' | 'ready' | 'failed' | 'used' | 'discarded' = 'loading';
  private ctx!: SceneContext;
  private city!: CityScene;
  private people: Character[] = [];
  private flaps: { pivot: THREE.Group; dir: number }[] = [];
  private prevWalk = 1.6; private prevRun = 3.2; private prevEye = 1.6;
  private origin = new THREE.Vector3();
  private zone = 'station';
  private kitRoot: THREE.Object3D | null = null;
  private concourse: ConcourseScene | null = null;
  private concourseGroup: THREE.Group | null = null;
  private escalatorMaps: THREE.Texture[] = [];
  private trainRoot: THREE.Object3D | null = null;
  private carTemplate: THREE.Object3D | null = null;
  private carGroup: THREE.Object3D | null = null;
  private trainDoors: { obj: THREE.Object3D; base: number; dir: number }[] = [];
  private escalatorDir = 1;
  private handrailMarkers: THREE.Mesh[] = [];

  constructor(ctx: SceneContext) { this.ctx = ctx; }

  async load(_p: SceneParams['stationworld'], progress: ProgressFn) {
    const raw = await fetch('/content/stations/CJC.json').then((r) => r.json());
    const ex = raw.exits.find((e: any) => e.scene && e.status === 'open' && e.spawn) ?? raw.exits[0];
    this.city = new CityScene(this.ctx);
    await this.city.load({ station: 'CJC', exitRef: ex.ref, spawn: ex.spawn }, (f) => progress(f * 0.75));
    // flatten the OSM city into this one Scene (no nested city scene at runtime)
    this.scene.background = this.city.scene.background;
    this.scene.fog = this.city.scene.fog;
    this.scene.environment = this.city.scene.environment;
    this.scene.environmentIntensity = 0.85;
    this.collision = this.city.collisionWorld;
    this.origin.copy(this.city.spawnWorld);
    this.hideCityNearStation();
    for (const child of [...this.city.scene.children]) this.scene.add(child);
    this.city.scene.clear();
    try {
      const kit = await this.ctx.assets.gltf('/assets/export/kit/SM_platform_underground.glb');
      this.kitRoot = kit.scene.clone(true); this.kitRoot.updateMatrixWorld(true);
      await this.swapSignage(this.kitRoot);
      this.kitRoot.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const mats = Array.isArray(m.material) ? m.material : [m.material]; for (const mt of mats) { const sm = mt as THREE.MeshStandardMaterial; if (sm && sm.map && /Escalator_Step/i.test(sm.name || sm.map.name || '')) this.escalatorMaps.push(sm.map); } });
    } catch (e) { swallow('cjcsw.kit', e); this.kitRoot = null; }
    try {
      const tg = await this.ctx.assets.gltf('/assets/export/kit/SM_Train_L1.glb');
      this.trainRoot = tg.scene.clone(true);
      this.trainRoot.traverse((o) => {
        const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
        const md = /^DOOR_C\d+_\d+_([ab])$/.exec(o.name);
        if (md) this.trainDoors.push({ obj: o, base: o.position.x, dir: md[1] === 'a' ? -1 : 1 });
      });
    } catch (e) { swallow('cjcsw.train', e); this.trainRoot = null; }
    try {
      const rs = new RideScene(this.ctx);
      await rs.load({ from: 'CJC', to: 'XMK' }, () => {});
      const car = rs.scene.getObjectByName('car');
      if (car) this.carTemplate = car.clone(true);
    } catch (e) { swallow('cjcsw.car', e); this.carTemplate = null; }
    try {
      this.concourse = new ConcourseScene(this.ctx);
      await this.concourse.load({ station: 'CJC', arrival: 'escalator', exitRef: ex.ref }, (_f) => {});
      const group = new THREE.Group(); group.position.set(this.origin.x + 8, 0.45, this.origin.z); this.concourseGroup = group;
      for (const child of [...this.concourse.scene.children]) group.add(child);
      this.scene.add(group);
      for (const seg of this.concourse.collisionWorld.segments()) this.collision.addSegment(seg.ax, seg.az, seg.bx, seg.bz, seg.y0, seg.y1);
    } catch (e) { swallow('cjcsw.concourse', e); this.concourse = null; }
    this.buildStationV2();
    this.buildExitStreet(this.origin.x + 70, this.origin.z);
    this.lightStreet(this.origin.x + 70, this.origin.z);
    // solid street walls framing the exit, like the reference city
    for (const side of [-1, 1]) {
      const bx = this.origin.x + side * 20, bz = this.origin.z - 28;
      const h = side < 0 ? 18 : 15;
      this.box(14, h, 12, bx, h / 2, bz, new THREE.MeshStandardMaterial({ color: side < 0 ? 0x9b9185 : 0x8c9694, roughness: 0.88 }));
      this.box(14.5, 0.4, 12.5, bx, h + 0.2, bz, new THREE.MeshStandardMaterial({ color: 0x5f554a, roughness: 0.8 }), false);
      for (let f = 0; f < 5; f++) for (let w = 0; w < 4; w++) this.box(1.9, 1.3, 0.07, bx - 5.4 + w * 3.6, 4 + f * 2.6, bz + 6.05, new THREE.MeshStandardMaterial({ color: 0x26383f, roughness: 0.12, metalness: 0.65 }), false);
      for (let w = 0; w < 3; w++) this.box(3.4, 2.2, 0.08, bx - 4.5 + w * 5, 1.2, bz + 6.06, new THREE.MeshStandardMaterial({ color: 0x89b6bd, roughness: 0.12, metalness: 0.45, emissive: 0x1a3034, emissiveIntensity: 0.6 }), false);
      this.box(15.4, 0.45, 0.3, bx, 3.1, bz + 6.12, new THREE.MeshStandardMaterial({ color: side < 0 ? 0x7a4e3d : 0x3f6f78, roughness: 0.6 }), false);
      this.collision.addBox(bx, bz, 14, 12);
    }
    // street canyon left/right of the exit, so the city reads like the reference
    for (const side of [-1, 1]) {
      const bx = this.origin.x + side * 11, bz = this.origin.z - 16;
      this.box(6, 12, 18, bx, 6, bz, new THREE.MeshStandardMaterial({ color: side < 0 ? 0x9b8f80 : 0x87908f, roughness: 0.88 }));
      this.box(6.5, 0.35, 18.4, bx, 12.2, bz, new THREE.MeshStandardMaterial({ color: 0x554b41, roughness: 0.8 }), false);
      const fx = bx - side * 3.02;
      for (let f = 0; f < 4; f++) for (let zz = 0; zz < 4; zz++) this.box(0.07, 1.25, 2.0, fx, 4.2 + f * 2.1, bz - 6.6 + zz * 4.4, new THREE.MeshStandardMaterial({ color: 0x26383f, roughness: 0.25, metalness: 0.3 }), false);
      for (let zz = 0; zz < 4; zz++) this.box(0.08, 2.2, 3.0, fx, 1.2, bz - 6.6 + zz * 4.4, new THREE.MeshStandardMaterial({ color: 0x89b6bd, roughness: 0.2, metalness: 0.2 }), false);
      this.box(0.3, 0.4, 17.4, fx, 3.1, bz, new THREE.MeshStandardMaterial({ color: side < 0 ? 0x7a4e3d : 0x3f6f78, roughness: 0.6 }), false);
      this.collision.addBox(bx, bz, 6, 18);
    }
    // readable Chen Clan Academy paifang at the exit, in the same scene
    const lx = this.origin.x + 7, lz = this.origin.z - 17;
    const red = new THREE.MeshStandardMaterial({ color: 0x8f3d2f, roughness: 0.8 });
    const roof = new THREE.MeshStandardMaterial({ color: 0x3e5c4a, roughness: 0.75 });
    for (const x of [-4.2, -1.4, 1.4, 4.2]) this.box(0.35, 5.0, 0.35, lx + x, 2.5, lz, red);
    this.box(9.4, 0.35, 0.5, lx, 5.0, lz, red);
    this.box(8.4, 0.25, 0.35, lx, 5.55, lz, roof, false);
    this.box(10.6, 0.22, 1.0, lx, 5.9, lz, roof, false);
    const lmSign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.58), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '陈家祠', size: 58, color: '#f3e8cf', weight: 700 }, { text: 'CHEN CLAN ACADEMY', size: 16, color: '#d8c9ad' }], 768, 180, '#6f2f25'), roughness: 0.6 }));
    lmSign.position.set(lx, 4.55, lz + 0.3); this.scene.add(lmSign);
    this.buildPeople();
    progress(1); this.state = 'ready';
  }

  private hideCityNearStation() {
    const o = this.origin;
    const exitX = o.x + 11;
    const streetX = o.x + 70;
    this.city.scene.traverse((obj) => {
      const im = obj as THREE.InstancedMesh;
      if (im.isInstancedMesh) {
        const m = new THREE.Matrix4(), pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
        let changed = false;
        for (let i = 0; i < im.count; i++) {
          im.getMatrixAt(i, m); m.decompose(pos, q, sc);
          const road = (pos.x > exitX - 2 && pos.x < exitX + 48 && Math.abs(pos.z - o.z) < 9) || (pos.x > streetX - 2 && pos.x < streetX + 48 && Math.abs(pos.z - o.z) < 9);
          const station = Math.hypot(pos.x - o.x, pos.z - o.z) < 16;
          const concourse = pos.x > o.x - 8 && pos.x < o.x + 72 && Math.abs(pos.z - o.z) < 16;
          if (road || station || concourse) { m.compose(pos, q, new THREE.Vector3(0, 0, 0)); im.setMatrixAt(i, m); changed = true; }
        }
        if (changed) im.instanceMatrix.needsUpdate = true;
      }
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      if (m.geometry?.type === 'PlaneGeometry' || m.geometry?.type === 'CircleGeometry') return;
      const b = new THREE.Box3().setFromObject(m); const c = b.getCenter(new THREE.Vector3()); const size = b.getSize(new THREE.Vector3());
      const ex = o.x + 70;
      if (m.geometry?.type === 'SphereGeometry') return;
      if (b.max.y > 2 && b.max.x > ex - 8 && b.min.x < ex + 34 && b.max.z > o.z - 9 && b.min.z < o.z + 9) { m.visible = false; return; }
      if (size.x > 60 || size.z > 60) return;
      // clear everything inside the station footprint; keep the big merged ground/road meshes
      const inExitStreet = (c.x > exitX + 1 && c.x < exitX + 48 && Math.abs(c.z - o.z) < 10) || (c.x > streetX + 1 && c.x < streetX + 48 && Math.abs(c.z - o.z) < 10);
      const inConcourse = c.x > o.x - 8 && c.x < o.x + 72 && Math.abs(c.z - o.z) < 16;
      if (Math.hypot(c.x - o.x, c.z - o.z) < 16 || Math.hypot(c.x - exitX, c.z - o.z) < 18 || (inExitStreet && b.max.y > 2) || inConcourse) m.visible = false;
    });
  }

  private box(w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, cast = true) {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; this.scene.add(o); return o;
  }

  private buildStation() {
    const o = this.origin;
    const s = this.scene;
    const cream = new THREE.MeshStandardMaterial({ color: 0xd2c8b6, roughness: 0.88 });
    const floor = new THREE.MeshStandardMaterial({ color: 0x7c8079, roughness: 0.72 });
    const ceiling = new THREE.MeshStandardMaterial({ color: 0x202628, roughness: 0.8 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x8d9695, roughness: 0.3, metalness: 0.7 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x343a3c, roughness: 0.8 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xa7ccd5, roughness: 0.08, transparent: true, opacity: 0.28, transmission: 0.45 });
    const z = o.z;
    // station floor and roof: ground-level hall inserted into the city
    this.box(28, 0.25, 34, o.x, 0.15, z + 17, floor, false);
    for (let i = -6; i <= 6; i++) this.box(0.035, 0.012, 33, o.x + i * 2, 0.29, z + 17, new THREE.MeshStandardMaterial({ color: 0x5f6665, roughness: 0.8 }), false);
    for (let i = 0; i < 17; i++) this.box(27, 0.012, 0.035, o.x, 0.29, z + i * 2, new THREE.MeshStandardMaterial({ color: 0x5f6665, roughness: 0.8 }), false);
    this.box(28, 0.2, 34, o.x, 5.6, z + 17, ceiling, false);
    for (const x of [-13.7, 13.7]) this.box(0.4, 8.0, 34, o.x + x, 4.0, z + 17, cream);
    for (const x of [-4.4, 4.4]) this.box(0.28, 5.6, 0.3, o.x + x, 2.8, z + 34, cream);
    // reference style: black slatted ceiling, long linear lights, white columns, concrete tiles
    for (let i = 0; i < 60; i++) this.box(27.5, 0.06, 0.055, o.x, 5.47, z + i * 0.55, new THREE.MeshStandardMaterial({ color: 0x31383a, roughness: 0.7 }), false);
    for (const x of [-10, -5, 0, 5, 10]) this.box(0.16, 0.05, 32, o.x + x, 5.42, z + 17, new THREE.MeshStandardMaterial({ color: 0xfff3d8, emissive: 0xffe1ac, emissiveIntensity: 1.8 }), false);
    // full rear wall behind the train, so the platform reads as an enclosed station
    this.box(28, 8.0, 0.35, o.x, 4.0, z + 34, cream);
    // yellow wayfinding chevrons on the floor toward the exit
    for (let i = 0; i < 3; i++) {
      const zz = z + 5 + i * 2.2;
      for (const sgn of [-1, 1]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.02, 0.18), new THREE.MeshStandardMaterial({ color: 0xe0b93f, roughness: 0.7 }));
        bar.position.set(o.x + sgn * 0.65, 0.31, zz); bar.rotation.y = sgn * 0.55; s.add(bar);
      }
    }
    // entrance opening at street side (z=0): two piers + header
    for (const x of [-14, -4.2, 4.2, 14]) this.box(0.5, 8.0, 0.5, o.x + x, 4.0, z, cream);
    this.box(10, 0.8, 0.5, o.x, 5.0, z, cream);
    const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 0.6), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '出站 · 陈家祠', size: 46, color: '#f5f2e5', weight: 700 }, { text: 'EXIT · CHEN CLAN ACADEMY', size: 18, color: '#cbd8d4' }], 768, 180, '#2f5360'), roughness: 0.6 }));
    exitSign.position.set(o.x, 4.2, z - 0.3); exitSign.rotation.y = Math.PI; (exitSign.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide; s.add(exitSign);
    // the exit opens onto a real street: asphalt, lane markings and a crosswalk
    this.box(32, 0.06, 28, o.x, 0.18, z - 12, new THREE.MeshStandardMaterial({ color: 0x45494a, roughness: 0.95 }), false);
    for (let i = -4; i <= 4; i++) this.box(4.2, 0.02, 0.18, o.x + i * 4.8, 0.22, z - 12, new THREE.MeshStandardMaterial({ color: 0xd8d3c4, roughness: 0.7 }), false);
    for (let i = 0; i < 8; i++) this.box(0.55, 0.02, 3.2, o.x - 4 + i * 1.15, 0.23, z - 1.8, new THREE.MeshStandardMaterial({ color: 0xe0dbcd, roughness: 0.7 }), false);
    // original CJC style: square columns, timber benches, tactile strip, warm coffered ceiling
    for (const x of [-7.5, 7.5]) for (const zz of [10, 18, 26]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 5.3, 18), new THREE.MeshStandardMaterial({ color: 0xe6e0d2, roughness: 0.5 }));
      col.position.set(o.x + x, 2.9, z + zz); col.castShadow = true; s.add(col);
      this.box(1.1, 0.18, 1.1, o.x + x, 0.29, z + zz, new THREE.MeshStandardMaterial({ color: 0x8f8a7e, roughness: 0.7 }), false);
    }
    for (const x of [-10.6, 10.6]) for (const zz of [14, 22]) {
      this.box(3.2, 0.12, 0.6, o.x + x, 0.72, z + zz, new THREE.MeshStandardMaterial({ color: 0x8a684d, roughness: 0.72 }));
      this.box(3.2, 0.55, 0.12, o.x + x, 1.02, z + zz - 0.28, new THREE.MeshStandardMaterial({ color: 0x8a684d, roughness: 0.72 }));
      this.box(0.12, 0.55, 0.55, o.x + x - 1.5, 0.55, z + zz, new THREE.MeshStandardMaterial({ color: 0x4a4f4d, roughness: 0.6 }), false);
      this.box(0.12, 0.55, 0.55, o.x + x + 1.5, 0.55, z + zz, new THREE.MeshStandardMaterial({ color: 0x4a4f4d, roughness: 0.6 }), false);
    }
    this.box(26, 0.04, 0.35, o.x, 0.305, z + 20.4, new THREE.MeshStandardMaterial({ color: 0xe2c15a, roughness: 0.7 }), false);
    // platform at the back (z+20), concourse with gates at z+8
    this.box(26, 0.45, 0.5, o.x, 0.3, z + 20, steel, false);
    this.box(26, 0.45, 0.5, o.x, 0.3, z + 26, steel, false);
    for (const x of [-10, -5, 0, 5, 10]) this.box(0.32, 4.2, 0.32, o.x + x, 2.1, z + 23, steel);
    for (let i = -3; i <= 3; i++) {
      this.box(0.5, 1.1, 1.6, o.x + i * 2, 0.75, z + 8, steel);
      for (const dir of [-1, 1]) {
        const g = new THREE.Group(); g.position.set(o.x + i * 2 + dir * 0.8, 1.1, z + 8);
        const f = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.9, 0.06), glass); f.position.x = -dir * 0.37; g.add(f); s.add(g); this.flaps.push({ pivot: g, dir });
      }
    }
    // ticket machines / kiosk / benches
    for (const x of [-10.5, -9.0]) this.box(1.4, 2.0, 0.9, o.x + x, 1.0, z + 5, new THREE.MeshStandardMaterial({ color: 0xc8bfae, roughness: 0.6 }));
    this.box(4.5, 1.0, 2.0, o.x + 8.5, 0.5, z + 6, new THREE.MeshStandardMaterial({ color: 0xd3b28c, roughness: 0.7 }));
    for (const x of [-8, 8]) for (const zz of [14, 18]) { this.box(2.6, 0.15, 0.6, o.x + x, 0.45, z + zz, new THREE.MeshStandardMaterial({ color: 0x9a6b4a, roughness: 0.8 })); }
    // static train at the platform, grounded
    this.box(46, 0.12, 3.6, o.x, 0.06, z + 23, dark, false);
    for (const zz of [21.8, 24.2]) this.box(46, 0.08, 0.1, o.x, 0.16, z + zz, steel, false);
    this.box(44, 2.8, 2.7, o.x, 1.7, z + 23, new THREE.MeshStandardMaterial({ color: 0xd8dad3, roughness: 0.45 }));
    for (let i = -4; i <= 4; i++) {
      this.box(1.15, 2.05, 0.12, o.x + i * 4.4, 1.25, z + 21.62, new THREE.MeshStandardMaterial({ color: 0x8f9997, roughness: 0.4, metalness: 0.4 }), false);
      this.box(0.9, 0.55, 0.13, o.x + i * 4.4, 1.85, z + 21.63, glass, false);
    }
    this.box(44, 0.22, 0.07, o.x, 0.95, z + 21.60, new THREE.MeshStandardMaterial({ color: 0x9a5d44, roughness: 0.6 }), false);
    this.box(44, 0.12, 0.08, o.x, 2.9, z + 21.60, new THREE.MeshStandardMaterial({ color: 0x9a5d44, roughness: 0.6 }), false);
    this.box(26, 0.04, 0.35, o.x, 0.05, z + 20.4, new THREE.MeshStandardMaterial({ color: 0xe2c15a, roughness: 0.7 }), false);
    for (let i = -8; i <= 8; i++) this.box(1.4, 0.8, 0.06, o.x + i * 2.3, 1.95, z + 21.6, glass, false);
    for (const xx of [-16, -8, 0, 8, 16]) for (const zz of [21.9, 24.1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.16, 12), dark); w.rotation.z = Math.PI / 2; w.position.set(o.x + xx, 0.35, z + zz); s.add(w); }
    // platform screen doors between the platform and the train
    for (let i = -4; i <= 4; i++) {
      const x = o.x + i * 4.0;
      this.box(0.12, 2.5, 0.12, x + 1.9, 1.25, z + 21.4, steel, false);
      if (i < 4) this.box(3.4, 2.15, 0.05, x + 3.8, 1.55, z + 21.4, glass, false);
      this.box(4.0, 0.16, 0.2, x, 2.6, z + 21.4, steel, false);
    }
    const toSign = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 0.6), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '往 广州东站', size: 52, color: '#f4f1e4', weight: 700 }, { text: 'TO GUANGZHOU EAST', size: 18, color: '#c8d4d0' }], 768, 180, '#294a57'), roughness: 0.6, side: THREE.DoubleSide }));
    toSign.visible = false;
    // signage / lights
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 0.8), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '陈家祠站 · 1号线', size: 68, color: '#eef0e9', weight: 700 }, { text: 'CHEN CLAN ACADEMY · LINE 1', size: 22, color: '#b9c2c3' }], 1024, 200, '#27343d'), roughness: 0.65 }));
    sign.position.set(o.x, 3.3, z + 30); s.add(sign);
    for (const zz of [4, 10, 16, 22, 28]) {
      this.box(22, 0.06, 0.2, o.x, 5.44, z + zz, new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xffe6b8, emissiveIntensity: 1.3 }), false);
      const l = new THREE.PointLight(0xffe8c8, 2.6, 11, 1.8); l.position.set(o.x, 4.8, z + zz); s.add(l);
    }
    for (const x of [-13.45, 13.45]) {
      this.box(0.08, 1.15, 32, o.x + x, 0.62, z + 17, new THREE.MeshStandardMaterial({ color: 0x52676b, roughness: 0.8 }), false);
      for (const zz of [5, 14, 23, 30]) {
        const ad = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.55), new THREE.MeshStandardMaterial({ map: textBoard([{ text: zz === 14 ? '陈家祠 · 岭南建筑' : '广州地铁 1号线', size: 46, color: '#f1ead8', weight: 700 }, { text: zz === 14 ? 'CHEN CLAN ACADEMY' : 'GUANGZHOU METRO LINE 1', size: 16, color: '#c7bca8' }], 768, 300, '#315246'), roughness: 0.6, side: THREE.DoubleSide }));
        ad.position.set(o.x + x + (x < 0 ? 0.06 : -0.06), 2.25, z + zz); ad.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; s.add(ad);
      }
    }
    const hallName = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 0.75), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '陈家祠站 · 站厅', size: 62, color: '#f4f1e6', weight: 700 }, { text: 'CHEN CLAN ACADEMY · CONCOURSE', size: 20, color: '#c8d4d2' }], 1024, 200, '#294a57'), roughness: 0.6, side: THREE.DoubleSide }));
    hallName.position.set(o.x, 3.55, z + 9); s.add(hallName);
    const platformName = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 0.7), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '1号站台 · 往广州东站', size: 46, color: '#f4f1e6', weight: 700 }, { text: 'PLATFORM 1 · TO GUANGZHOU EAST', size: 16, color: '#c8d4d2' }], 1024, 190, '#294a57'), roughness: 0.6, side: THREE.DoubleSide }));
    platformName.position.set(o.x, 3.2, z + 20.8); platformName.rotation.y = Math.PI; (platformName.material as THREE.MeshStandardMaterial).side = THREE.FrontSide; s.add(platformName);
    for (const [x, label] of [[-13.35, 'G 出口 · 康王北路'], [13.35, 'D 出口 · 中山七路']] as const) {
      const board = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 0.55), new THREE.MeshStandardMaterial({ map: textBoard([{ text: label, size: 38, color: '#20262a', weight: 700 }], 768, 150, '#e0b93f'), roughness: 0.6, side: THREE.DoubleSide }));
      board.position.set(o.x + x, 2.65, z + 4.5); board.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; s.add(board);
    }
    const route = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.8), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '1号线', size: 64, color: '#f5efdd', weight: 700 }, { text: '西塱 → 陈家祠 → 公园前 → 广州东站', size: 22, color: '#cfd8d4' }], 768, 360, '#294a57'), roughness: 0.6, side: THREE.DoubleSide }));
    route.position.set(o.x - 13.4, 2.5, z + 29); route.rotation.y = Math.PI / 2; s.add(route);
    // original platform-kit props (the same GLB PlatformScene uses)
    for (const zz of [7, 15, 23, 30]) {
      this.addKit('SM_Wall_AdBox_1', o.x - 13.3, 1.75, z + zz, 0.75, Math.PI / 2);
      this.addKit('KIT_PSD_LineMapPoster' as any, o.x + 13.3, 1.6, z + zz, 0.7, -Math.PI / 2);
    }
    for (const [xx, zz] of [[-9, 12], [9, 12], [-9, 20], [9, 20]]) this.addKit('KIT_Bench_Stainless_4Seat', o.x + xx, 0.3, z + zz, 0.9, Math.PI / 2);
    for (const xx of [-12, 12]) this.addKit('KIT_Bin_Stainless', o.x + xx, 0.3, z + 6, 0.9, 0);
    this.addKit('SM_Wall_StationName', o.x, 3.0, z + 31.5, 0.8, Math.PI);
    this.addKit('SM_PSD_LineMapPoster', o.x - 13.25, 2.1, z + 12, 0.7, Math.PI / 2);
    // platform shell bays and columns from the same platform GLB
    for (let zz = 3; zz <= 30; zz += 9) this.addKit('KIT_PlatformSlab_Bay9', o.x, 0.315, z + zz, 1.0, 0);
    for (const zz of [8, 17, 26]) for (const xx of [-7.5, 7.5]) this.addKit('KIT_Column_D800', o.x + xx, 0.3, z + zz, 1.0, 0);
    this.addKit('SM_Escalator_Down', o.x + 10.8, 0.3, z + 26.0, 0.55, Math.PI / 2);
    for (let i = -2; i <= 2; i++) this.addKit(i % 2 ? 'KIT_PSD_SlidingDoor_B' : 'KIT_PSD_Fixed_2700', o.x + i * 4.0, 0.3, z + 21.1, 1.0, 0);
    this.collision.addSegment(o.x - 14, z, o.x - 14, z + 34);
    this.collision.addSegment(o.x + 14, z, o.x + 14, z + 34);
    this.collision.addSegment(o.x - 14, z + 34, o.x + 14, z + 34);
    this.collision.addSegment(o.x - 14, z, o.x - 4.2, z); this.collision.addSegment(o.x + 4.2, z, o.x + 14, z);
  }

  private addKit(name: string, x: number, y: number, z: number, scale = 1, rotY = 0) {
    if (!this.kitRoot) return false;
    let src: THREE.Mesh | null = null;
    this.kitRoot.traverse((o) => { const m = o as THREE.Mesh; if (!src && m.isMesh && m.name === name) src = m; });
    if (!src) return false;
    const mesh = src as THREE.Mesh;
    const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    g.computeBoundingBox(); const bb = g.boundingBox!; const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
    g.translate(-cx, -bb.min.y, -cz);
    const m = new THREE.Mesh(g, mesh.material); m.position.set(x, y, z); m.rotation.y = rotY; m.scale.setScalar(scale);
    m.castShadow = true; m.receiveShadow = true; this.scene.add(m); return true;
  }

  /** Use the complete 144 m platform GLB as the underground station, with a stair shaft to the OSM street. */
  private buildStationV2() {
    const o = this.origin;
    const s = this.scene;
    const kit = this.kitRoot;
    if (!kit) { this.buildStation(); return; }
    // platform local x spans +-72.3, z +-10, floor around y=0; put the east end under the exit
    kit.position.set(o.x - 72.3, -8.6, o.z);
    s.add(kit);
    if (this.trainRoot) {
      this.trainRoot.position.set(o.x - 72.3, -8.6, o.z + 6.8);
      s.add(this.trainRoot);
      if (this.carTemplate) {
        const car = this.carTemplate.clone(true); car.position.set(o.x - 18, -8.6, o.z + 6.8); this.carGroup = car; s.add(car);
        // guarantee a full longitudinal bench on the left side as well
        const seatMat = new THREE.MeshStandardMaterial({ color: 0x3a4043, roughness: 0.45, metalness: 0.4 });
        const seat = new THREE.Mesh(new THREE.BoxGeometry(15, 0.16, 0.62), seatMat); seat.position.set(0, 0.48, -0.72); car.add(seat);
        const back = new THREE.Mesh(new THREE.BoxGeometry(15, 0.72, 0.08), seatMat); back.position.set(0, 0.86, -0.96); back.rotation.x = -0.10; car.add(back);
        const under = new THREE.Mesh(new THREE.BoxGeometry(15, 0.36, 0.06), new THREE.MeshStandardMaterial({ color: 0x2b2d2f, roughness: 0.7 })); under.position.set(0, 0.22, -1.04); car.add(under);
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(15, 0.06, 0.06), new THREE.MeshStandardMaterial({ color: 0xc96235, roughness: 0.6 })); stripe.position.set(0, 0.12, -1.10); car.add(stripe);
      }
      if (!this.carTemplate) {
      // interior floor and a few seats, so boarding is physical
      this.box(42, 0.08, 2.7, o.x - 18, -8.56, o.z + 6.8, new THREE.MeshStandardMaterial({ color: 0x5f7297, roughness: 0.8 }), false);
      for (const x of [-34, -20, -6]) for (const side of [-1, 1]) this.box(4.0, 0.45, 0.5, o.x + x, -8.2, o.z + 6.8 + side * 0.8, new THREE.MeshStandardMaterial({ color: 0xc4c9c6, roughness: 0.4, metalness: 0.5 }), false);
      const l = new THREE.PointLight(0xe8f1ff, 4.5, 16, 1.5); l.position.set(o.x - 18, -5.5, o.z + 6.8); s.add(l);
      // a real interior shell in the same Scene, so the player can walk in
      const tx = o.x - 18, tz = o.z + 6.8;
      const carWhite = new THREE.MeshStandardMaterial({ color: 0xe8eae5, roughness: 0.55 });
      const carBlue = new THREE.MeshStandardMaterial({ color: 0x5f7297, roughness: 0.8 });
      const carSteel = new THREE.MeshStandardMaterial({ color: 0xc4c9c6, roughness: 0.3, metalness: 0.65 });
      this.box(20, 0.08, 2.9, tx, -8.56, tz, new THREE.MeshStandardMaterial({ color: 0x263747, roughness: 0.82 }), false);
      this.box(9, 2.2, 0.08, tx - 5.5, -7.4, tz - 1.15, carWhite);
      this.box(9, 2.2, 0.08, tx + 5.5, -7.4, tz - 1.15, carWhite);
      this.box(20, 2.2, 0.08, tx, -7.4, tz + 1.15, carWhite);
      this.box(20, 0.08, 2.3, tx, -6.5, tz, carWhite, false);
      for (const x of [-7, 0, 7]) this.box(0.09, 2.2, 0.09, tx + x, -7.4, tz, carSteel);
      for (const x of [-7, 0, 7]) this.box(0.09, 0.09, 2.6, tx + x, -6.1, tz, carSteel);
      for (const x of [-7.2, -3.6, 0, 3.6, 7.2]) for (const z of [-0.62, 0.62]) this.box(2.3, 0.42, 0.5, tx + x, -8.15, tz + z, new THREE.MeshStandardMaterial({ color: 0x3a4043, roughness: 0.5, metalness: 0.35 }), false);
      for (const x of [-7.2, -3.6, 0, 3.6, 7.2]) for (const z of [-0.82, 0.82]) this.box(2.3, 0.65, 0.12, tx + x, -7.9, tz + z, new THREE.MeshStandardMaterial({ color: 0x3a4043, roughness: 0.5, metalness: 0.35 }), false);
      for (const z of [-1.02, 1.02]) this.box(18, 0.07, 0.08, tx, -8.4, tz + z, new THREE.MeshStandardMaterial({ color: 0xc96235, roughness: 0.6 }), false);
      for (const side of [-1, 1]) for (const x of [-7, -1, 5, 11]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.95, 0.04), new THREE.MeshPhysicalMaterial({ color: 0xbcd9e2, roughness: 0.08, transparent: true, opacity: 0.32 }));
        win.position.set(tx + x, -7.25, tz + side * 1.10); s.add(win);
        this.box(4.2, 0.12, 0.12, tx + x, -6.72, tz + side * 1.10, carSteel, false);
      }
      for (const side of [-1, 1]) for (const x of [-8, -2, 4, 10]) this.box(3.6, 0.55, 0.12, tx + x, -7.85, tz + side * 0.82, new THREE.MeshStandardMaterial({ color: 0xc96235, roughness: 0.55 }), false);
      for (const x of [-8, 4, 10]) this.box(0.08, 0.08, 2.6, tx + x, -6.25, tz, new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffe1ac, emissiveIntensity: 1.2 }), false);
      const darkGlass = new THREE.MeshPhysicalMaterial({ color: 0x1f2f36, roughness: 0.12, metalness: 0.4, transparent: true, opacity: 0.75 });
      for (const side of [-1, 1]) for (const x of [-8, -3, 2, 7]) {
        this.box(4.4, 0.82, 0.04, tx + x, -7.45, tz + side * 1.08, darkGlass, false);
        this.box(4.4, 0.08, 0.1, tx + x, -7.0, tz + side * 1.12, carSteel, false);
      }
      for (const side of [-1, 1]) for (const [x, txt, bg] of [[-5.5, '绿色出行', '#3f8a58'], [4.0, '广州地铁', '#d6b649']] as const) {
        const ad = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.0), new THREE.MeshStandardMaterial({ map: textBoard([{ text: txt, size: 44, color: '#ffffff', weight: 700 }, { text: 'GUANGZHOU METRO', size: 14, color: '#e8f3e6' }], 768, 240, bg), roughness: 0.5, side: THREE.DoubleSide }));
        ad.position.set(tx + x, -6.9, tz + side * 1.09); ad.rotation.y = side > 0 ? Math.PI : 0; s.add(ad);
      }
      for (const x of [-7, 0, 7]) {
        this.box(0.05, 2.1, 0.05, tx + x, -7.45, tz - 0.7, carSteel);
        this.box(0.05, 2.1, 0.05, tx + x, -7.45, tz + 0.7, carSteel);
        for (const z of [-0.7, 0.7]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.025, 8, 16), new THREE.MeshStandardMaterial({ color: 0xe0b83f, roughness: 0.5 })); ring.rotation.x = Math.PI / 2; ring.position.set(tx + x, -6.65, tz + z); s.add(ring); }
      }
          }
    }
    // a few fill lights under the platform ceiling
    for (const x of [-118, -86, -54]) { const l = new THREE.PointLight(0xffe8c8, 2.8, 26, 1.7); l.position.set(o.x + x, -2.5, o.z); s.add(l); }
    // stair shaft from platform level up to the street at the east end
    const sx0 = o.x, sx1 = o.x + 11, steps = 22;
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps, t1 = (i + 1) / steps;
      const y = -8.6 * (1 - t0);
      this.box(0.55, 0.18, 4.2, sx0 + (sx1 - sx0) * t0, y + 0.09, o.z, new THREE.MeshStandardMaterial({ color: 0xb8b4aa, roughness: 0.8 }), false);
    }
    for (const z of [-2.25, 2.25]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.1, 0.12), new THREE.MeshStandardMaterial({ color: 0x6e7370, roughness: 0.4, metalness: 0.6 }));
      rail.position.set(o.x + 5.5, -3.8, o.z + z); rail.rotation.z = Math.atan2(8.6, 11); s.add(rail);
      this.box(11.4, 1.0, 0.12, o.x + 5.5, -4.3, o.z + z, new THREE.MeshPhysicalMaterial({ color: 0xa7ccd5, roughness: 0.1, transparent: true, opacity: 0.25 }), false);
    }
    // stairwell shell: solid walls and ceiling hide the city ground underside while climbing
    for (const z of [-2.55, 2.55]) this.box(11.2, 8.8, 0.18, o.x + 5.5, -4.25, o.z + z, new THREE.MeshStandardMaterial({ color: 0xbdb5a7, roughness: 0.85 }), false);
    this.box(9.0, 0.16, 5.4, o.x + 4.5, -0.2, o.z, new THREE.MeshStandardMaterial({ color: 0x343b3d, roughness: 0.8 }), false);
    for (const x of [o.x + 1.5, o.x + 5, o.x + 8.5]) { const l = new THREE.PointLight(0xffe8c8, 4, 8, 1.6); l.position.set(x, 1.2, o.z); s.add(l); this.box(0.6, 0.05, 0.2, x, -0.35, o.z, new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffe1ac, emissiveIntensity: 1.6 }), false); }
    // moving handrail markers: same speed as the escalator carry
    for (const zz of [-2.3, 2.3]) for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.04, 0.08), new THREE.MeshStandardMaterial({ color: 0xffe3a8, emissive: 0xffc56e, emissiveIntensity: 1.1 }));
      const t0 = i / 5; m.position.set(o.x + 11 * t0, -8.6 * (1 - t0) + 0.9, o.z + zz); s.add(m); this.handrailMarkers.push(m);
    }
    // street-side portal
    for (const x of [o.x + 10.6]) for (const z of [-2.6, 2.6]) this.box(0.35, 4.2, 0.35, x, 2.1, o.z + z, new THREE.MeshStandardMaterial({ color: 0xd2c8b6, roughness: 0.8 }));
    this.box(0.35, 0.5, 6.0, o.x + 10.8, 4.0, o.z, new THREE.MeshStandardMaterial({ color: 0xd2c8b6, roughness: 0.8 }));
    const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.6), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '出站 · 中山七路', size: 44, color: '#f5f2e5', weight: 700 }, { text: 'EXIT · ZHONGSHAN 7 RD', size: 18, color: '#cbd8d4' }], 768, 170, '#2f5360'), roughness: 0.6, side: THREE.DoubleSide }));
    exitSign.position.set(o.x + 10.4, 3.3, o.z); exitSign.rotation.y = -Math.PI / 2; s.add(exitSign);
    // collision: platform sides, rear end, stair rails; city collision carries the street
    const tx = o.x - 18, tz = o.z + 6.8;
    this.collision.addSegment(tx - 10, tz - 1.5, tx - 2, tz - 1.5);
    this.collision.addSegment(tx + 2, tz - 1.5, tx + 10, tz - 1.5);
    this.collision.addSegment(tx - 10, tz + 1.05, tx + 10, tz + 1.05);
    this.collision.addSegment(tx - 10, tz - 1.5, tx - 10, tz + 1.05);
    this.collision.addSegment(tx + 10, tz - 1.5, tx + 10, tz + 1.05);
    this.collision.addSegment(o.x - 145, o.z - 10.2, o.x, o.z - 10.2);
    this.collision.addSegment(o.x - 145, o.z + 10.2, o.x, o.z + 10.2);
    this.collision.addSegment(o.x - 145, o.z - 10.2, o.x - 145, o.z + 10.2);
    this.collision.addSegment(o.x, o.z - 10.2, o.x, o.z - 2.3);
    this.collision.addSegment(o.x, o.z + 2.3, o.x, o.z + 10.2);
    // a couple of people on the platform
    for (let i = 0; i < 6; i++) {
      const q = new Character(outfitFor(i % 2 ? 'passenger' : 'tourist', 90 + i), 7);
      q.position.set(o.x - 15 - i * 6, -8.6, o.z + (i % 2 ? 3 : -3));
      q.traverse((obj) => { const m = obj as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); s.add(q); this.people.push(q);
    }
  }

  private buildExitStreet(ex: number, ez: number) {
    const asphalt = new THREE.MeshStandardMaterial({ color: 0x3d4244, roughness: 0.38, metalness: 0.18 });
    this.box(44, 0.06, 14, ex + 20, 0.19, ez, asphalt, false);
    for (let i = 0; i < 8; i++) this.box(3.2, 0.02, 0.16, ex + 4 + i * 5, 0.23, ez, new THREE.MeshStandardMaterial({ color: 0xd8d3c4, roughness: 0.7 }), false);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const bx = ex + 9 + i * 12, bz = ez + side * 11;
        const h = 8 + (i % 2) * 4;
        this.box(10, h, 7, bx, h / 2, bz, new THREE.MeshStandardMaterial({ color: [0x9e8d7b, 0x889493, 0xb09a80][i], roughness: 0.58, metalness: 0.18 }));
        this.box(10.4, 0.3, 7.4, bx, h + 0.15, bz, new THREE.MeshStandardMaterial({ color: 0x5f554a, roughness: 0.8 }), false);
        const face = bz - side * 3.52;
        for (let f = 0; f < 3; f++) for (let w = 0; w < 3; w++) this.box(1.8, 1.15, 0.07, bx - 2.8 + w * 2.8, 3.2 + f * 2.1, face, new THREE.MeshStandardMaterial({ color: 0x26383f, roughness: 0.25, metalness: 0.3 }), false);
        this.box(8.8, 2.0, 0.08, bx, 1.15, face, new THREE.MeshStandardMaterial({ color: 0x89b6bd, roughness: 0.2, metalness: 0.2 }), false);
        this.collision.addBox(bx, bz, 10, 7);
      }
    }
    for (let i = 0; i < 5; i++) {
      const x = ex + 6 + i * 8;
      this.box(0.14, 4.4, 0.14, x, 2.2, ez + 5.6, new THREE.MeshStandardMaterial({ color: 0x53676b, roughness: 0.4, metalness: 0.55 }));
      this.box(0.8, 0.12, 0.8, x, 4.4, ez + 5.6, new THREE.MeshStandardMaterial({ color: 0xffedc8, emissive: 0xffd69a, emissiveIntensity: 0.9 }), false);
    }
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.6), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '出站 · 中山七路', size: 46, color: '#f5f2e5', weight: 700 }, { text: 'EXIT · ZHONGSHAN 7 RD', size: 18, color: '#cbd8d4' }], 768, 180, '#2f5360'), roughness: 0.6, side: THREE.DoubleSide }));
    sign.position.set(ex + 0.2, 3.3, ez); sign.rotation.y = Math.PI / 2; this.scene.add(sign);
  }

  private lightStreet(ex: number, ez: number) {
    const key = new THREE.DirectionalLight(0xffdfb5, 3.4);
    key.position.set(ex - 24, 34, ez + 38); key.target.position.set(ex + 18, 0, ez); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024); key.shadow.camera.left = -40; key.shadow.camera.right = 40; key.shadow.camera.top = 40; key.shadow.camera.bottom = -40; key.shadow.camera.far = 120;
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.04;
    this.scene.add(key, key.target);
    const fill = new THREE.DirectionalLight(0x8fb8ff, 1.3); fill.position.set(ex + 26, 14, ez - 26); fill.target.position.set(ex + 14, 0, ez); this.scene.add(fill, fill.target);
    const rim = new THREE.DirectionalLight(0xffc98f, 1.8); rim.position.set(ex + 4, 10, ez + 34); rim.target.position.set(ex + 20, 0, ez); this.scene.add(rim, rim.target);
    this.scene.add(new THREE.AmbientLight(0xdfe8f0, 0.18));
    const exitFill = new THREE.PointLight(0xffe6c0, 4, 14, 1.6); exitFill.position.set(ex + 2, 3.4, ez); this.scene.add(exitFill);
  }

  private async swapSignage(root: THREE.Object3D) {
    const swaps: Array<[string, string]> = [
      ['M_Sign_StationName', 'T_Sign_StationName_CJC'], ['M_PSD_Header_A', 'T_PSD_Header_CJC_A'], ['M_PSD_Header_B', 'T_PSD_Header_CJC_B'],
      ['M_Sign_Dir_AL', 'T_Sign_Direction_CJC_AL'], ['M_Sign_Dir_AR', 'T_Sign_Direction_CJC_AR'], ['M_Sign_Dir_BL', 'T_Sign_Direction_CJC_BL'], ['M_Sign_Dir_BR', 'T_Sign_Direction_CJC_BR'],
      ['M_PIS', 'T_PIS_CJC'], ['M_LineMap', 'T_LineMap_Poster_CJC'], ['M_Sign_Exit', 'T_Sign_Exit_CJC'],
    ];
    const names = new Set(swaps.map(([m]) => m)); const by = new Map<string, THREE.MeshStandardMaterial[]>();
    root.traverse((o) => { const mesh = o as THREE.Mesh; if (!mesh.isMesh) return; const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.MeshStandardMaterial[]; for (const m of mats) { if (!names.has(m.name)) continue; const c = m.clone(); c.userData.shared = false; if (Array.isArray(mesh.material)) mesh.material = (mesh.material as THREE.Material[]).map((x) => x === m ? c : x); else mesh.material = c; const arr = by.get(c.name) ?? []; arr.push(c); by.set(c.name, arr); } });
    await Promise.all(swaps.map(async ([mat, file]) => {
      const mats = by.get(mat); if (!mats?.length) return;
      try { const tex = await this.ctx.assets.texture('/assets/textures/signage/' + file + '.png', { wrap: false, flipY: false }); for (const m of mats) { const prev = m.map; if (prev) { tex.offset.copy(prev.offset); tex.repeat.copy(prev.repeat); tex.wrapS = prev.wrapS; tex.wrapT = prev.wrapT; } m.map = tex; if (m.emissiveMap) m.emissiveMap = tex; m.needsUpdate = true; } } catch { }
    }));
  }

  private buildPeople() {
    const o = this.origin;
    for (let i = 0; i < 10; i++) {
      const q = new Character(outfitFor(i % 3 ? 'passenger' : 'tourist', 80 + i), 7);
      q.position.set(o.x + [-8, 6, -4, 8, -10, 3, -6, 10, -2, 5][i], 0, o.z + [5, 7, 11, 14, 17, 20, 23, 26, 29, 31][i]);
      q.activity = i % 3 === 0 ? 'talk' : i % 4 === 0 ? 'idle' : 'walk';
      q.userData.baseZ = q.position.z;
      q.traverse((obj) => { const m = obj as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); this.scene.add(q); this.people.push(q);
    }
  }

  enter() {
    const { player, ui, engine } = this.ctx;
    player.collision = this.collision; player.bounds = null; player.opts.eyeHeight = 1.6;
    this.prevWalk = player.opts.walkSpeed; this.prevRun = player.opts.runSpeed; this.prevEye = player.opts.eyeHeight;
    player.opts.walkSpeed = 3.0; player.opts.runSpeed = 6.0; player.heightAt = (px, pz) => {
      const dx = px - this.origin.x;
      if (dx <= 0 && dx > -145 && Math.abs(pz - this.origin.z) < 10.2) return -8.6;
      if (dx > 0 && dx < 11) return -8.6 + (9.05 * dx) / 11;
      if (dx >= 11 && dx < 70 && Math.abs(pz - this.origin.z) < 14) return 0.45;
      return 0.18;
    };
    player.teleport(this.origin.x - 18, this.origin.z, -Math.PI / 2, 0); player.position.y = -8.6;
    this.zone = 'station';
    ui.showHud(true, 'walk'); this.setZone();
    ui.toast('陈家祠站 · 站台 → 站厅 → 出站', 'info', 5000);
    engine.setCityPost(true); engine.setExposure(0.9);
    engine.setGrade({ saturation: 1.02, contrast: 1.06, vignette: 0.14, tint: [1, 1, 1] });
    engine.setLook({ toneMapping: THREE.ACESFilmicToneMapping, exposure: 0.9, bloom: { strength: 0.05, radius: 0.4, threshold: 1.2 } });
    this.ctx.interactor.add({ id: 'escalator-dir', kind: 'generic', position: new THREE.Vector3(this.origin.x + 10.4, 0, this.origin.z), radius: 3.0, label: () => this.escalatorDir > 0 ? '扶梯方向：上行' : '扶梯方向：下行', onActivate: () => { this.escalatorDir *= -1; this.ctx.ui.toast(this.escalatorDir > 0 ? '扶梯：上行' : '扶梯：下行', 'info', 1800); } });
    this.ctx.interactor.add({ id: 'train-board', kind: 'door', position: new THREE.Vector3(this.origin.x - 18, -7.8, this.origin.z + 5.8), radius: 4.0, label: () => '上车 / 下车', onActivate: () => this.ctx.ui.toast('车门已开，走进车厢即可', 'ok', 2500) });
    this.state = 'ready';
  }

  private setZone() {
    this.ctx.ui.setLocation({ zh: '陈家祠站', en: 'Chen Clan Academy · station world' }, this.zone === 'station' ? { zh: '站台 / 站厅', en: 'Platform / Concourse' } : { zh: '真实街区', en: 'Real street' });
  }

  update(dt: number, time: number) {
    this.ctx.player.update(dt);
    this.concourse?.animate(dt);
    const trainZ = this.origin.z + 6.8;
    const insideTrain = Math.abs(this.ctx.player.position.z - trainZ) < 1.5 && this.ctx.player.position.x > this.origin.x - 30 && this.ctx.player.position.x < this.origin.x - 6;
    if (this.trainRoot) this.trainRoot.visible = !insideTrain;
    if (this.carGroup) this.carGroup.visible = insideTrain || Math.abs(this.ctx.player.position.z - trainZ) < 3.4;
    const nearTrain = Math.abs(this.ctx.player.position.z - (this.origin.z + 5.8)) < 4 && Math.abs(this.ctx.player.position.x - (this.origin.x - 18)) < 26;
    for (const d of this.trainDoors) { const target = nearTrain ? d.dir * 0.85 : 0; d.obj.position.x += (d.base + target - d.obj.position.x) * Math.min(1, dt * 6); }
    for (const tex of this.escalatorMaps) tex.offset.x += dt * 0.9;
    const pp = this.ctx.player.position;
    if (pp.x > this.origin.x && pp.x < this.origin.x + 11 && pp.y < 0.1) pp.x += dt * 2.2 * this.escalatorDir;
    for (const m of this.handrailMarkers) {
      m.position.x += dt * 2.2 * this.escalatorDir;
      if (m.position.x > this.origin.x + 11) m.position.x = this.origin.x;
      if (m.position.x < this.origin.x) m.position.x = this.origin.x + 11;
      const tt = (m.position.x - this.origin.x) / 11; m.position.y = -8.6 * (1 - tt) + 0.9;
    }
    const z = this.ctx.player.position.z;
    const x = this.ctx.player.position.x;
    if (this.concourseGroup) this.concourseGroup.visible = this.ctx.player.position.y > -0.8 && x < this.origin.x + 72;
    const next = x < this.origin.x + 70 ? 'station' : 'street';
    if (next !== this.zone) { this.zone = next; this.setZone(); }
    const near = Math.abs(z - (this.origin.z + 8)) < 4;
    this.flaps.forEach((f) => { const t = near ? f.dir * 1.3 : 0; f.pivot.rotation.y += (t - f.pivot.rotation.y) * Math.min(1, dt * 7); });
    this.people.forEach((p, i) => { p.stride = (p.stride ?? 0) + dt * 0.8; p.update(dt); if (p.activity === 'walk') { p.position.z = Math.min(this.origin.z + 32, Math.max(this.origin.z + 3, p.position.z + Math.sin(time * 0.3 + i) * dt * 1.2)); p.rotation.y = Math.PI * 0.5; } });
  }

  leave() { this.ctx.engine.setCityPost(false); this.ctx.player.opts.walkSpeed = this.prevWalk; this.ctx.player.opts.runSpeed = this.prevRun; this.ctx.player.opts.eyeHeight = this.prevEye; }
  dispose() { disposeObject(this.scene); }
}
