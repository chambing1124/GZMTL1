import * as THREE from 'three';
import type { GameScene, SceneContext, SceneParams, ProgressFn } from './types';
import { CollisionWorld, type Seg } from '../core/Collision';
import { disposeObject } from '../core/Assets';
import { dedupeMaterials, bakeStatic } from '../core/bake';
import { Character, outfitFor } from '../world/character';
import { textBoard } from '../world/markers';
import { L } from '../core/i18n';
import { Guide } from '../world/guide';
import { STATION_PACKS, buildStationBlock } from '../world/modularKit';
import { buildMetroEntrance } from '../world/metroEntrance';
import { GX_DOOR_L, GX_DOOR_R } from '../world/gxDoors';
import { addStreetTrees, addParkedCars, addCrosswalk, addManholes, addLampPosts, addFarDistrict, addMovingCars, addTrafficLights, addStreetDressing } from '../world/streetProps';
import { CityScene } from './CityScene';
import { ConcourseScene } from './ConcourseScene';
import { RideScene } from './RideScene';
import { takeCar, carryCar } from './carCarry';
import { makeChenjiaci } from '../world/cartoonLandmarks';
import { makeVilla, makeMartyrsGate, makeTianhuan, makeGuangxiao, makeXilangSteel } from '../world/stationLandmarks';
import { openShop } from '../ui/panels/shop';
import { openMenu } from '../ui/panels/menu';
import type { Shop, Station } from '../api/types';

const LANDMARKS: Record<string, { build: () => THREE.Group; name: string; info: string }> = {
  CJC: { build: makeChenjiaci, name: '陈氏书院', info: '岭南宗祠建筑瑰宝：灰塑、木雕、石雕、砖雕与陶塑脊饰。' },
  XMK: { build: makeGuangxiao, name: '光孝寺', info: '广州最古老的佛寺之一，红墙绿瓦与七层塔。' },
  LSLY: { build: makeMartyrsGate, name: '烈士陵园纪念堂', info: '广州起义烈士陵园：石牌坊、红门与中轴纪念建筑。' },
  DSK: { build: makeVilla, name: '东山洋楼', info: '红砖清水墙、罗马柱与老榕树下的东山口。' },
  TYXL: { build: makeTianhuan, name: '天环广场', info: '双鱼造型玻璃穹顶与下沉式城市广场。' },
  XL: { build: makeXilangSteel, name: '广钢遗址', info: '西塱的工业记忆：红砖厂房、高炉与双烟囱。' },
};

const STREET_PROFILES: Record<string, { road: number; walk: number; tree: number; bay: number; setback: number; canopy: number; lamp: number }> = {
  CJC: { road: 11, walk: 1.8, tree: 9, bay: 12, setback: 0.1, canopy: 0.68, lamp: 12 }, XMK: { road: 14, walk: 2.2, tree: 10, bay: 14, setback: 0.35, canopy: 0.72, lamp: 14 },
  LSLY: { road: 16, walk: 3.2, tree: 12, bay: 15, setback: 0.5, canopy: 0.78, lamp: 15 }, DSK: { road: 12.5, walk: 3.0, tree: 10, bay: 13, setback: 0.25, canopy: 0.75, lamp: 13 },
  TYXL: { road: 24, walk: 4.5, tree: 14, bay: 18, setback: 1.2, canopy: 0.58, lamp: 20 }, XL: { road: 18, walk: 4.0, tree: 13, bay: 16, setback: 0.6, canopy: 0.85, lamp: 16 },
};

/** CJC StationWorld: real OSM city + one ground-level station hall in the same Scene. */
export default class StationWorld implements GameScene<'stationworld'> {
  private station = 'CJC';
  private deckY = -8.6;
  private groundStation = false;
  private arriveInCar = false;
  private stationParams!: SceneParams['stationworld'];
  private stationName = { zh: '陈家祠站', en: 'Chen Clan Academy' };
  readonly id = 'stationworld' as const;
  readonly scene = new THREE.Scene();
  collision = new CollisionWorld(8);
  state: 'loading' | 'ready' | 'failed' | 'used' | 'discarded' = 'loading';
  private ctx!: SceneContext;
  private city!: CityScene;
  private people: Character[] = [];
  private flaps: { pivot: THREE.Group; dir: number }[] = [];
  private cjcDoors: { pivot: THREE.Group; dir: number }[] = [];
  private cjcGate = new THREE.Vector3();
  private cjcSite = new THREE.Vector2();
  private cjcPlane = 0;
  private cjcDoorZ = 0;
  private cjcDoorSegs: Seg[] = [];
  private cjcSideHalls: { leaves: THREE.Group[]; segs: Seg[]; x: number; z: number; face: number }[] = [];
  private cjcMeshes: THREE.Mesh[] = [];
  private cjcCache = new Map<number, number>();
  private cjcRay = new THREE.Raycaster();
  private prevWalk = 1.6; private prevRun = 3.2; private prevEye = 1.6;
  private origin = new THREE.Vector3();
  private zone = 'station';
  /** 所有程序化小方块都挂到这里，最后统一合批（减少 draw call） */
  private staticRoot: THREE.Group | null = null;
  private staticUnitBox: THREE.BoxGeometry | null = null;
  /** 扶梯载人状态（由 update 驱动，离开场景即失效） */
  private ride: { from: THREE.Vector3; to: THREE.Vector3; t: number; down: boolean } | null = null;
  private landmarkAt: THREE.Vector3 | null = null;
  private landmarkSpec: { name: string; info: string } | null = null;
  private stData: Station | null = null;
  private stallProps = new Map<string, THREE.Object3D[]>();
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
  private departing = false;
  private departT = 0;
  private departNext: string | null = null;
  private preparedNext: any = null;
  private departStops: string[] = [];
  private trainState: 'waiting' | 'arriving' | 'atPlatform' = 'waiting';
  private trainCountdown = 18;
  private trainTimer = 0;
  private trainStopX = 0;
  private trainZ = 0;
  private trainDir: 1 | -1 = 1;
  private traffic: Array<{ g: THREE.Group; dir: number; speed: number; min: number; max: number; turn: number; v: number }> = [];
  private streetWalkers: { c: Character; speed: number; points: THREE.Vector3[]; idx: number; wait: number; cross: boolean; queue: THREE.Vector3; crossIdx: number }[] = [];
  private streetExitX = 0;
  private signals: Array<{ red: THREE.MeshStandardMaterial; green: THREE.MeshStandardMaterial; offset: number }> = [];
  private crossings: number[] = [];
  /** 远景轮廓楼：只在远处可见，玩家靠近后隐藏，交给细节楼 */
  private farLod: Array<{ m: THREE.Mesh; x: number }> = [];
  private signalT = 0;
  private signalPhase: 'green' | 'yellow' | 'red' = 'green';
  private streetMaps: { roadMap?: THREE.Texture; roadNormal?: THREE.Texture; roadRough?: THREE.Texture; walkMap?: THREE.Texture; facadeMap?: THREE.Texture; facadeRough?: THREE.Texture } = {};
  private boardCanvas: HTMLCanvasElement | null = null;
  private boardTex: THREE.CanvasTexture | null = null;
  private boardMesh: THREE.Mesh | null = null;
  private boardEl: HTMLElement | null = null;
  private handrailTex: THREE.Texture | null = null;
  private guide: Guide | null = null;
  private entryMask: THREE.Mesh | null = null;
  private lastBoardSec = -1;

  constructor(ctx: SceneContext) { this.ctx = ctx; }

  async load(_p: SceneParams['stationworld'], progress: ProgressFn) {
    this.station = _p.station || 'CJC'; this.stationParams = _p;
    const raw = await fetch('/content/stations/' + this.station + '.json').then((r) => r.json());
    this.stationName = { zh: raw.name?.zh || this.station, en: raw.name?.en || this.station };
    this.groundStation = raw.level === 'ground'; this.deckY = this.groundStation ? 0.15 : -8.6;
    const ex = raw.exits.find((e: any) => e.scene && e.status === 'open' && e.spawn) ?? raw.exits[0];
    this.city = new CityScene(this.ctx);
    await this.city.load({ station: this.station, exitRef: ex.ref, spawn: ex.spawn }, (f) => progress(f * 0.75));
    // flatten the OSM city into this one Scene (no nested city scene at runtime)
    this.applyGoldenSky();
    this.scene.environment = this.city.scene.environment;
    this.scene.environmentIntensity = 0.85;
    this.origin.copy(this.city.spawnWorld);
    // copy city collision, leaving the platform-to-stair passage open
    this.collision = new CollisionWorld(8);
    for (const seg of this.city.collisionWorld.segments()) {
      const mx = (seg.ax + seg.bx) / 2, mz = (seg.az + seg.bz) / 2;
      if (mx > this.origin.x - 5 && mx < this.origin.x + 85 && mz > this.origin.z - 60 && mz < this.origin.z + 40) continue;
      this.collision.addSegment(seg.ax, seg.az, seg.bx, seg.bz);
    }
    this.hideCityNearStation();
    {
      for (const ch of this.city.scene.children) ch.visible = false;
      this.city.scene.traverse((o) => { const m=o as THREE.Mesh; if (!m.isMesh) return; let q: THREE.Object3D|null=o, inCity=false; while(q){ if(q.name==='City XL'){inCity=true;break;} q=q.parent; } if(!inCity) return; if(/road|ground|rail|bridge|depot|shelter|track/i.test(m.name)) return; m.visible=false; });
      const osmBlocks = this.city.scene.getObjectByName('XL_concrete');
      if (osmBlocks) osmBlocks.visible = false;
      this.city.scene.traverse((o) => {
        const m = o as THREE.Mesh; if (!m.isMesh || !m.geometry || !/^XL_/i.test(m.name)) return;
        if (/road|bridge|ground|rail|platform|track|depot|shelter/i.test(m.name)) return;
        m.visible = false;
      });
    }
    for (const child of [...this.city.scene.children]) this.scene.add(child);
    this.city.scene.clear();
    await this.loadStreetPBR();
    try {
      const kitFile = raw.level === 'ground' ? 'SM_platform_xl.glb' : 'SM_platform_underground.glb';
      const kit = await this.ctx.assets.gltf('/assets/export/kit/' + kitFile);
      this.kitRoot = kit.scene.clone(true); this.kitRoot.updateMatrixWorld(true);
      this.kitRoot.traverse((o) => { if (/^SM_PIS_Screen/i.test(o.name)) o.visible = false; });
      await this.swapSignage(this.kitRoot);
      this.kitRoot.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const mats = Array.isArray(m.material) ? m.material : [m.material]; for (const mt of mats) { const sm = mt as THREE.MeshStandardMaterial; if (sm && sm.map && /Escalator_Step/i.test(sm.name || sm.map.name || '')) this.escalatorMaps.push(sm.map); } });
    } catch { this.kitRoot = null; }
    try {
      const tg = await this.ctx.assets.gltf('/assets/export/kit/SM_Train_L1.glb');
      this.trainRoot = tg.scene.clone(true);
      // Line 1 livery band applied as geometry, independent of the GLB texture
      for (const yy of [-6.95, -7.45]) for (const zz of [-1.53, 1.53]) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(140, 0.18, 0.05), new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.35, metalness: 0.25, emissive: 0x4a3608, emissiveIntensity: 0.25 }));
        band.position.set(0, yy, zz); this.trainRoot.add(band);
      }
      this.trainRoot.traverse((o) => {
        const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; const mats = Array.isArray(m.material) ? m.material : [m.material]; const out = mats.map((raw) => { const mm = (raw as THREE.MeshStandardMaterial).clone(); if (/M_Train_Body/i.test(mm.name)) { mm.map = null; mm.color.setHex(0xf4e6a4); mm.roughness = 0.45; mm.metalness = 0.15; } else if (/M_Train_Stripe/i.test(mm.name)) { mm.map = null; mm.color.setHex(0xe2a92a); mm.roughness = 0.35; mm.metalness = 0.35; } else if (/M_Train_Door/i.test(mm.name)) { mm.map = null; mm.color.setHex(0xf2c230); mm.roughness = 0.4; } else if (/M_Train_Glass/i.test(mm.name)) { mm.color.setHex(0x1b2b33); mm.roughness = 0.08; mm.metalness = 0.5; } else if (/M_Train_Under/i.test(mm.name)) { mm.map = null; mm.color.setHex(0x2e3436); } mm.needsUpdate = true; return mm; }); m.material = Array.isArray(m.material) ? out : out[0]; }
        const md = /^DOOR_C\d+_\d+_([ab])$/.exec(o.name);
        if (md) this.trainDoors.push({ obj: o, base: o.position.x, dir: md[1] === 'a' ? -1 : 1 });
      });
    } catch { this.trainRoot = null; }
    try {
      const rs = new RideScene(this.ctx);
      await rs.load({ from: 'CJC', to: 'XMK' }, () => {});
      const car = rs.scene.getObjectByName('car');
      if (car) this.carTemplate = car.clone(true);
    } catch { this.carTemplate = null; }
    try {
      this.concourse = new ConcourseScene(this.ctx);
      await this.concourse.load({ station: this.station, arrival: 'escalator', exitRef: ex.ref }, (_f) => {});
      const group = new THREE.Group(); group.position.set(this.origin.x + 8, 0.45, this.origin.z); this.concourseGroup = group;
      for (const child of [...this.concourse.scene.children]) group.add(child);
      group.traverse((o) => {
        const m = o as THREE.Mesh; if (!m.isMesh || !m.geometry) return; m.geometry.computeBoundingBox(); const bb = m.geometry.boundingBox; if (!bb) return;
        const sx = bb.max.x - bb.min.x, sy = bb.max.y - bb.min.y;
        if (sx < 50 || sy < 2.5) return;
        const mat = (m.material as THREE.MeshStandardMaterial).clone();
        mat.onBeforeCompile = (shader) => {
          shader.vertexShader = 'varying vec3 vLocalPos;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLocalPos = position;');
          shader.fragmentShader = 'varying vec3 vLocalPos;\n' + shader.fragmentShader.replace('void main() {', 'void main() {\n  if (vLocalPos.x > -9.5 && vLocalPos.x < 3.5 && vLocalPos.y > 0.0 && vLocalPos.y < 3.5 && vLocalPos.z > -3.8 && vLocalPos.z < 3.8) discard;');
        };
        mat.needsUpdate = true; m.material = mat;
      });
      this.scene.add(group);
    } catch { this.concourse = null; }

    this.buildStationV2();
    // 统一站厅（方案 B）：站体 GLB 自带的站厅楼板与地面站厅重叠，隐藏掉避免"两层楼板打架"
    {
      let hidden = 0;
      this.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        if (/^SM_Concourse_Slab/i.test(m.name || '')) { m.visible = false; hidden++; }
      });
      if (hidden) console.warn('[station] 隐藏重复站厅楼板:', hidden);
    }
    // 记录站体实际包围盒：heightAt 只在这个范围内下沉到站台层，范围外一律地面
    {
      const box = new THREE.Box3();
      const size = new THREE.Vector3();
      this.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.geometry) return;
        if (!/^SM_/.test(m.name || '')) return;   // 只取站体自身的构件
        const wpos = new THREE.Vector3(); m.getWorldPosition(wpos);
        if (Math.abs(wpos.y - this.deckY) > 2.0) return;
        const b = new THREE.Box3().setFromObject(m);
        if (b.isEmpty()) return;
        box.union(b);
      });
      if (!box.isEmpty()) {
        box.getSize(size);
        // 用实测范围 + 4m 余量（不再按固定偏移夹紧，避免覆盖到没有几何的区域）
        (this as any).stationBox = {
          minX: box.min.x - 4, maxX: box.max.x + 4,
          minZ: box.min.z - 4, maxZ: box.max.z + 4,
        };
        console.warn('[station] 站体包围盒(实用值) x', Math.round(box.min.x - 4), '~', Math.round(box.max.x + 4),
          ' z', Math.round(box.min.z - 4), '~', Math.round(box.max.z + 4));
        console.warn('[station] 站体范围 x', Math.round(box.min.x), '~', Math.round(box.max.x), ' z', Math.round(box.min.z), '~', Math.round(box.max.z));
      }
    }
    await this.buildExitStreet(this.origin.x + 70, this.origin.z);
    this.lightStreet(this.origin.x + 70, this.origin.z);
    // solid street walls framing the exit, like the reference city
    // XMK：这两组"街墙"盒子（±20/−28、±11/−16）正好落在光孝寺院红线内，会直接杵在殿前广场上，
    // 既挡视线也是那几道空气墙的碰撞来源，XMK 不摆
    for (const side of [-1, 1]) {
      if (this.station === 'XMK') break;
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
      if (this.station === 'XMK') break;
      const bx = this.origin.x + side * 11, bz = this.origin.z - 16;
      this.box(6, 12, 18, bx, 6, bz, new THREE.MeshStandardMaterial({ color: side < 0 ? 0x9b8f80 : 0x87908f, roughness: 0.88 }));
      this.box(6.5, 0.35, 18.4, bx, 12.2, bz, new THREE.MeshStandardMaterial({ color: 0x554b41, roughness: 0.8 }), false);
      const fx = bx - side * 3.02;
      for (let f = 0; f < 4; f++) for (let zz = 0; zz < 4; zz++) this.box(0.07, 1.25, 2.0, fx, 4.2 + f * 2.1, bz - 6.6 + zz * 4.4, new THREE.MeshStandardMaterial({ color: 0x26383f, roughness: 0.25, metalness: 0.3 }), false);
      for (let zz = 0; zz < 4; zz++) this.box(0.08, 2.2, 3.0, fx, 1.2, bz - 6.6 + zz * 4.4, new THREE.MeshStandardMaterial({ color: 0x89b6bd, roughness: 0.2, metalness: 0.2 }), false);
      this.box(0.3, 0.4, 17.4, fx, 3.1, bz, new THREE.MeshStandardMaterial({ color: side < 0 ? 0x7a4e3d : 0x3f6f78, roughness: 0.6 }), false);
      this.collision.addBox(bx, bz, 6, 18);
    }
    // final safety: keep the platform -> concourse -> street corridor free of cross walls
    const clean = new CollisionWorld(8);
    for (const seg of this.collision.segments()) {
      const mx = (seg.ax + seg.bx) / 2, mz = (seg.az + seg.bz) / 2;
      if (Math.abs(mz - this.origin.z) < 5.0 && mx > this.origin.x - 120 && mx < this.origin.x + 90) continue;
      clean.addSegment(seg.ax, seg.az, seg.bx, seg.bz);
    }
    for (const d of this.collision.discs()) clean.addDisc(d.x, d.z, d.r);
    this.collision = clean;
    // keep the street's centre lane walkable: building AABBs can protrude into it
    const streetClean = new CollisionWorld(8);
    for (const seg of this.collision.segments()) {
      const mx = (seg.ax + seg.bx) / 2, mz = (seg.az + seg.bz) / 2;
      if (mx > this.origin.x + 62 && Math.abs(mz - this.origin.z) < 6.5) continue;
      streetClean.addSegment(seg.ax, seg.az, seg.bx, seg.bz);
    }
    for (const d of this.collision.discs()) streetClean.addDisc(d.x, d.z, d.r);
    this.collision = streetClean;
    // the plaza gate/side-hall segments were added before these safety rebuilds: rebind to the survivors
    if (this.cjcDoors.length) {
      const gz = this.cjcDoorZ, gx = this.cjcSite.x;
      this.cjcDoorSegs = this.collision.segments()
        .filter((s) => s.az === gz && s.bz === gz && Math.abs(s.ax - gx) < 2.5 && Math.abs(s.bx - gx) < 2.5) as Seg[];
      for (const h of this.cjcSideHalls) {
        h.segs = this.collision.segments()
          .filter((s) => Math.abs(s.ax - h.face) < 0.01 && Math.abs(s.bx - h.face) < 0.01 && Math.abs((s.az + s.bz) / 2 - h.z) < 1.3) as Seg[];
      }
    }
    // 全场合批：所有分站建造分支都走完后再合并（减少 draw call）
    try {
      const keepRe = /(train|car|board|door|psd|human|npc|guide|arrow|marker|spark|water|sky|glass|yanglou|villa)/i;
      const keep = (o: THREE.Object3D) => {
        if (keepRe.test(o.name || '')) return true;
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return false;
        if ((mesh as any).isSkinnedMesh) return true;
        const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material | undefined;
        if (!mat) return true;
        if (!/Mesh(Standard|Basic|Lambert|Phong)Material/.test(mat.type)) return true;
        const std = mat as THREE.MeshStandardMaterial;
        if (std.map && (std.map as THREE.CanvasTexture).isCanvasTexture) return true;
        return false;
      };
      const reused = dedupeMaterials(this.scene);
      const { merged, removed } = bakeStatic(this.scene, keep);
      merged.name = 'baked_scene';
      this.scene.add(merged);
      console.warn('[station] 全场合批: 合并', removed, '个网格 →', merged.children.length, '个绘制（复用材质', reused, '）');
    } catch (e) { console.warn('[station] 全场合批失败', e); }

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

  /** XL: a 260x260m plaza south of the street, with the full 1:1 Steel site walkable in-place. */
  /** CJC: 120x120m forecourt, full compound set back from the road, with interior modules and a physical paifang. */
  private async buildChenjiaciPlaza(ex: number, ez: number) {
    const sx = ex + 30, sz = ez - 82, gateZ = sz + 31.0;
    const hide = new THREE.Box3(new THREE.Vector3(sx - 66, -30, ez - 150), new THREE.Vector3(sx + 66, 60, ez - 18));
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh || !m.geometry) return;
      m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld);
      if (hide.containsPoint(bb.getCenter(new THREE.Vector3()))) m.visible = false;
    });
    this.collision.filterSegments((s) => {
      const mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2;
      return !(mx > sx - 66 && mx < sx + 66 && mz > ez - 150 && mz < ez - 18);
    });
    const stone = new THREE.MeshStandardMaterial({ color: 0xa39c8e, roughness: .93 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x273a3c, roughness: .18, metalness: .3, transparent: true, opacity: .8 });
    const paving = new THREE.MeshStandardMaterial({ color: 0x8f8b80, roughness: .95 });
    const plaza = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), paving);
    plaza.rotation.x = -Math.PI / 2; plaza.position.set(sx, .12, ez - 85); plaza.receiveShadow = true; this.scene.add(plaza);
    // axial stone avenue from the street to the gate
    this.box(14, .10, 70, sx, .18, ez - 43, stone, false);
    for (let i = 0; i < 12; i++) this.box(12, .035, .18, sx, .24, ez - 14 - i * 5.6, new THREE.MeshStandardMaterial({ color: 0x6f6a60, roughness: .9 }), false);
    // full 1:1 compound, set back
    const glb = await this.ctx.assets.gltf('/assets/export/landmarks/Chenjiaci.glb');
    const site = glb.scene.clone(true);
    site.position.set(sx, .18, sz);
    site.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    this.scene.add(site);
    site.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) this.cjcMeshes.push(m); });
    // furniture-only interior (hall_interior.py no longer rebuilds the shell): lift it onto the
    // 1 m terrace and match each hall's horizontal scale
    try {
      const g = await this.ctx.assets.gltf('/assets/export/landmarks/CJC_Hall_Interior_Module.glb');
      const rooms: Array<[number, number, number]> = [[sz + 21, 22 / 24, 10 / 12], [sz - 4, 1, 1], [sz - 29, 26 / 24, 14 / 12]];
      for (const [cz, kx, kz] of rooms) {
        const m = g.scene.clone(true);
        m.position.set(sx, (this.cjcGround(sx, cz) ?? 1.1) - 0.55, cz);
        m.scale.set(kx, 1, kz);
        this.scene.add(m);
      }
    } catch { /* optional interior */ }
    // side halls: furniture-only interiors, turned to face the axis (assembly used ±90° and 1.22/0.82)
    try {
      const g = await this.ctx.assets.gltf('/assets/export/landmarks/CJC_SideHall_Interior_Module.glb');
      const spots: Array<[number, number, number]> = [[-22.5, sz + 11, Math.PI / 2], [-22.5, sz - 17, Math.PI / 2], [22.5, sz + 11, -Math.PI / 2], [22.5, sz - 17, -Math.PI / 2]];
      for (const [ox, cz, rot] of spots) {
        const m = g.scene.clone(true);
        m.position.set(sx + ox, (this.cjcGround(sx + ox, cz) ?? 0.63) - 0.39, cz);
        m.rotation.y = rot;
        m.scale.set(1.22, 0.82, 1.22);
        this.scene.add(m);
      }
    } catch { /* optional side interior */ }
    // 内厅照明（沿用 LSLY 已验证参数）：三座正厅各一盏 210 强度点光 + 一层半球光补底
    {
      const halls = [sz + 21, sz - 4, sz - 29];
      for (const cz of halls) {
        const lamp = new THREE.PointLight(0xfff2dc, 110, 30, 1.35);
        lamp.position.set(sx, (this.cjcGround(sx, cz) ?? 1.1) + 4.6, cz);
        lamp.castShadow = false;
        this.scene.add(lamp);
      }
      this.scene.add(new THREE.HemisphereLight(0xd6e0ee, 0x4a4038, 0.18));
      (this as any).cjcHalls = halls.map((cz) => ({ x: sx, z: cz }));
    }
    // the GLB carries no lamp meshes: light each axial hall from a warm point light
    for (const cz of [sz + 21, sz - 4, sz - 29]) {
      const lamp = new THREE.PointLight(0xffd7a3, 16, 26, 1.5);
      lamp.position.set(sx, (this.cjcGround(sx, cz) ?? 0.63) + 3.0, cz);
      this.scene.add(lamp);
    }
    for (const [ox, cz] of [[-22.5, sz + 11], [-22.5, sz - 17], [22.5, sz + 11], [22.5, sz - 17]] as Array<[number, number]>) {
      const floorY = (this.cjcGround(sx + ox, cz) ?? 0.63);
      for (const dz of [-2.6, 2.6]) {
        const lamp = new THREE.PointLight(0xffd2a0, 9, 16, 1.5);
        lamp.position.set(sx + ox, floorY + 2.5, cz + dz);
        this.scene.add(lamp);
      }
    }
    // perimeter collision, with the central gate left open
    const c = this.collision;
    c.addSegment(sx - 31, gateZ, sx - 1.42, gateZ);
    c.addSegment(sx + 1.42, gateZ, sx + 31, gateZ);
    c.addSegment(sx - 31, sz - 41, sx + 31, sz - 41);
    c.addSegment(sx - 31, sz - 41, sx - 31, sz + 32);
    c.addSegment(sx + 31, sz - 41, sx + 31, sz + 32);
    // solid hall walls, with north-facing door openings
    // the hall shells are scaled per hall in assemble_cjc_checkin.py: body x ±12, y -4..6
    const addHall = (cz: number, kx: number, ky: number) => {
      const w = 24 * kx, doorW = 3.4;
      const front = cz + 4 * ky, back = cz - 6 * ky;
      c.addSegment(sx - w / 2, front, sx - doorW / 2, front);
      c.addSegment(sx + doorW / 2, front, sx + w / 2, front);
      c.addSegment(sx - w / 2, back, sx + w / 2, back);
      c.addSegment(sx - w / 2, back, sx - w / 2, front);
      c.addSegment(sx + w / 2, back, sx + w / 2, front);
      for (const px of [-10.2, -5.1, 5.1, 10.2]) c.addDisc(sx + px * kx, cz + 6 * ky, 0.24 * kx + 0.02); // round porch columns
    };
    addHall(sz + 21, 22 / 24, 10 / 12);  // front hall: 22 x 8.3 m, 3.4 m doorway
    addHall(sz - 4, 1, 1);
    addHall(sz - 29, 26 / 24, 14 / 12);
    // side halls: 10 x 8 m shell rotated 90° and scaled 1.22, doorway on the axis side
    const addSideHall = (cx: number, cz: number, inward: number) => {
      // body is 10 x 8 with the door wall 3 m in front of centre, 5 m behind it
      const face = cx + inward * 3 * 1.22, back = cx - inward * 5 * 1.22, hz = 5 * 1.22, door = 1.2;
      c.addSegment(face, cz - hz, face, cz - door);
      c.addSegment(face, cz + door, face, cz + hz);
      c.addSegment(back, cz - hz, back, cz + hz);
      c.addSegment(Math.min(face, back), cz - hz, Math.max(face, back), cz - hz);
      c.addSegment(Math.min(face, back), cz + hz, Math.max(face, back), cz + hz);
    };
    addSideHall(sx - 22.5, sz + 11, 1); addSideHall(sx - 22.5, sz - 17, 1);
    addSideHall(sx + 22.5, sz + 11, -1); addSideHall(sx + 22.5, sz - 17, -1);
    // module2_corridor.py: 8 columns every 3 m on the courtyard side (y=-1.15, r=.19),
    // a continuous low wall on the outer side (y=1.10..1.48), floor ±1.5.
    // Collision: posts only on the courtyard side (bays walkable), wall on the outer side
    // with one 2.4 m gateway where each side-hall doorway is.
    for (const cx of [sx - 16.5, sx + 16.5]) {
      const inward = cx < sx ? 1 : -1;
      const colX = cx + inward * 1.15, wallX = cx - inward * 1.3;
      for (let z = sz - 36; z <= sz + 36.001; z += 3) c.addDisc(colX, z, .19); // r=.19 matches module2_corridor.py
      let z = sz - 36;
      for (const h of [sz - 17, sz + 11]) {
        if (h - 1.2 > z) c.addSegment(wallX, z, wallX, h - 1.2);
        z = h + 1.2;
      }
      if (z < sz + 36) c.addSegment(wallX, z, wallX, sz + 36);
    }
    // hinged leaves for the four side-hall doorways (same idea as the gate)
    const sideWood = new THREE.MeshStandardMaterial({ color: 0x63381f, roughness: .84 });
    const sideTrim = new THREE.MeshStandardMaterial({ color: 0x46281a, roughness: .9 });
    for (const [ox, cz, inward] of [[-22.5, sz + 11, 1], [-22.5, sz - 17, 1], [22.5, sz + 11, -1], [22.5, sz - 17, -1]] as Array<[number, number, number]>) {
      const cx = sx + ox, face = cx + inward * 3 * 1.22;
      const base = (this.cjcGround(cx, cz) ?? 0.2) + 0.02, doorW = 1.16, doorH = 2.2;
      const leaves: THREE.Group[] = [], segs: Seg[] = [];
      for (const side of [-1, 1]) {
        const hingeZ = cz + side * 1.18;
        const pivot = new THREE.Group();
        pivot.position.set(face, base, hingeZ);
        pivot.userData.dir = side * inward * 1.25;
        const leaf = new THREE.Mesh(new THREE.BoxGeometry(.10, doorH, doorW), sideWood);
        leaf.position.set(0, doorH / 2, -side * doorW / 2);
        leaf.castShadow = true; pivot.add(leaf);
        for (const oz of [-.34, 0, .34]) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(.14, doorH - .12, .06), sideTrim);
          bar.position.set(0, doorH / 2, -side * doorW / 2 + oz); pivot.add(bar);
        }
        this.scene.add(pivot); leaves.push(pivot);
        segs.push(c.addSegment(face, hingeZ, face, cz));
      }
      this.cjcSideHalls.push({ leaves, segs, x: cx, z: cz, face });
    }
    // two hinged timber leaves filling the 2.8 m arch, auto-open as the player approaches
    this.cjcGate.set(sx, .18, gateZ);
    this.cjcSite.set(sx, sz);
    this.cjcPlane = gateZ;
    const doorBase = (this.cjcGround(sx, gateZ) ?? 0.22) + 0.02;   // sampled threshold
    const doorW = 1.44, doorH = 2.38 - doorBase, doorZ = gateZ + 0.06;
    this.cjcDoorZ = doorZ;
    const doorWood = new THREE.MeshStandardMaterial({ color: 0x6b3c27, roughness: .8, metalness: .08 });
    const doorTrim = new THREE.MeshStandardMaterial({ color: 0x4b2d1e, roughness: .9 });
    for (const side of [-1, 1]) {
      const hinge = sx + side * 1.42;
      const pivot = new THREE.Group(); pivot.position.set(hinge, doorBase, doorZ); this.scene.add(pivot);
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, .12), doorWood);
      leaf.position.set(-side * doorW / 2, doorH / 2, 0); leaf.castShadow = true; leaf.receiveShadow = true; pivot.add(leaf);
      for (const ox of [-.4, 0, .4]) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(.07, doorH - .16, .15), doorTrim);
        plank.position.set(-side * doorW / 2 + ox, doorH / 2, 0); pivot.add(plank);
      }
      this.cjcDoors.push({ pivot, dir: -side });
      this.cjcDoorSegs.push(this.collision.addSegment(hinge, doorZ, hinge - side * doorW, doorZ));
    }
    // 门额: the arch above the leaves stays open, so hang the name board there
    const board = textBoard([{ text: '陈氏书院', size: 104, color: '#e8d3a2', weight: 700 }], 820, 210, '#2a1a12');
    const bm = new THREE.Mesh(new THREE.PlaneGeometry(2.34, 0.6), new THREE.MeshBasicMaterial({ map: board, toneMapped: false }));
    bm.position.set(sx, 2.86, gateZ + 0.26); this.scene.add(bm);
    // 横披: timber lattice with 斗方, plus a backing panel so no light leaks through the arch
    const grain = document.createElement('canvas'); grain.width = 64; grain.height = 64;
    const gg = grain.getContext('2d')!;
    gg.fillStyle = '#5b3f26'; gg.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 64; i += 3) {
      gg.strokeStyle = 'rgba(38,22,10,' + (0.22 + Math.random() * 0.3).toFixed(2) + ')';
      gg.beginPath(); gg.moveTo(0, i); gg.bezierCurveTo(20, i + 1, 44, i - 1, 64, i); gg.stroke();
    }
    const grainTex = new THREE.CanvasTexture(grain); grainTex.colorSpace = THREE.SRGBColorSpace;
    grainTex.wrapS = grainTex.wrapT = THREE.RepeatWrapping; grainTex.repeat.set(3, 3);
    const frame = new THREE.MeshStandardMaterial({ map: grainTex, color: 0x9a7448, roughness: .8 });
    const slat = new THREE.MeshStandardMaterial({ color: 0x2a1a12, roughness: .88 });
    const lz = gateZ + 0.08;
    const bgc = document.createElement('canvas'); bgc.width = 8; bgc.height = 128;
    const bgg = bgc.getContext('2d')!;
    const grad = bgg.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#0a0605'); grad.addColorStop(.45, '#2a1a12'); grad.addColorStop(1, '#0a0605');
    bgg.fillStyle = grad; bgg.fillRect(0, 0, 8, 128);
    const backTex = new THREE.CanvasTexture(bgc); backTex.colorSpace = THREE.SRGBColorSpace;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.72), new THREE.MeshBasicMaterial({ map: backTex }));
    back.position.set(sx, 3.12, gateZ + 0.02); this.scene.add(back);
    this.box(3.06, .14, .16, sx, 2.43, lz, frame, false);
    this.box(3.06, .14, .16, sx, 3.87, lz, frame, false);
    this.box(.14, 1.58, .16, sx - 1.46, 3.15, lz, frame, false);
    this.box(.14, 1.58, .16, sx + 1.46, 3.15, lz, frame, false);
    for (const ry of [2.72, 3.02, 3.32, 3.62]) this.box(2.86, .07, .11, sx, ry, lz, slat, false);
    for (let i = -4; i <= 4; i++) this.box(.07, 1.42, .11, sx + i * .30, 3.15, lz, slat, false);
    const dfc = document.createElement('canvas'); dfc.width = 64; dfc.height = 64;
    const dfg = dfc.getContext('2d')!;
    dfg.fillStyle = '#4a3320'; dfg.fillRect(0, 0, 64, 64);
    dfg.strokeStyle = '#8a6a44'; dfg.lineWidth = 3; dfg.strokeRect(6, 6, 52, 52);
    dfg.strokeStyle = '#2a1a10'; dfg.lineWidth = 2; dfg.strokeRect(13, 13, 38, 38);
    dfg.fillStyle = '#7a5a38';
    dfg.beginPath(); dfg.moveTo(32, 18); dfg.lineTo(46, 32); dfg.lineTo(32, 46); dfg.lineTo(18, 32); dfg.closePath(); dfg.fill();
    dfg.fillStyle = '#2a1a10'; dfg.beginPath(); dfg.arc(32, 32, 6, 0, Math.PI * 2); dfg.fill();
    const dfTex = new THREE.CanvasTexture(dfc); dfTex.colorSpace = THREE.SRGBColorSpace;
    const dofang = new THREE.MeshStandardMaterial({ map: dfTex, roughness: .8 });
    for (const bx of [-1, 1]) for (const by of [3.02, 3.32]) {
      this.box(.17, .17, .15, sx + bx * .90, by, lz, dofang, false);
      this.box(.17, .17, .15, sx + bx * .30, by, lz, dofang, false);
    }
    // physical paifang at the plaza entrance
    const red = new THREE.MeshStandardMaterial({ color: 0x8e2f24, roughness: .78 });
    const tile = new THREE.MeshStandardMaterial({ color: 0x384344, roughness: .82 });
    for (const px of [-6, -2.2, 2.2, 6]) { this.box(.42, 5.2, .42, sx + px, 2.6, ez - 28, red); c.addDisc(sx + px, ez - 28, .24); }
    for (const px of [-6, -2.2, 2.2, 6]) this.box(1.3, .35, 1.3, sx + px, .18, ez - 28, stone, false);
    this.box(13.4, .38, .55, sx, 5.35, ez - 28, red);
    this.box(13.8, .26, 2.3, sx, 5.55, ez - 28, tile);
    this.box(11.0, .24, 1.9, sx, 5.82, ez - 28, tile);
    this.box(8.0, .22, 1.5, sx, 6.06, ez - 28, tile);
    for (const px of [-5.8, 5.8]) this.box(.22, .5, .8, sx + px, 5.35, ez - 28, red);
    const plq = textBoard([{ text: '陈家祠', size: 96, color: '#e8d3a2', weight: 700 }, { text: 'CHEN CLAN ACADEMY', size: 25, color: '#c9b58c' }], 900, 260, '#2b1b17');
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 1.35), new THREE.MeshBasicMaterial({ map: plq, toneMapped: false }));
    pm.position.set(sx, 4.55, ez - 27.72); this.scene.add(pm);
    // traditional shop rows on both sides, facing the axial avenue
    const wall = new THREE.MeshStandardMaterial({ color: 0xcfc7b5, roughness: .92 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x6a3a2b, roughness: .85 });
    const signNames = ['西关茶楼', '广绣坊', '岭南木雕', '陈家祠文创', '荔湾甜品', '西关饼家', '广彩瓷庄', '老广凉茶'];
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const bx = sx + side * 52, bz = ez - 42 - i * 18;
        this.box(18, 7, 12, bx, 3.5, bz, wall);
        const rf = new THREE.Mesh(new THREE.ConeGeometry(10, 2.1, 4), tile);
        rf.rotation.y = Math.PI / 4; rf.position.set(bx, 8.05, bz); rf.scale.z = .58; this.scene.add(rf);
        const fx = bx - side * 6.05;
        for (const zz of [-4, 0, 4]) this.box(.24, 4.2, .24, fx, 2.1, bz + zz, wood);
        this.box(.12, 2.6, 10, fx - side * .06, 1.5, bz, glass, false);
        const st = textBoard([{ text: signNames[(i + (side > 0 ? 4 : 0)) % signNames.length], size: 52, color: '#f0dfb8', weight: 700 }], 640, 140, '#2c211b');
        const sm = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 1.45), new THREE.MeshBasicMaterial({ map: st }));
        sm.position.set(fx - side * .12, 4.05, bz); sm.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2; this.scene.add(sm);
        this.collision.addBox(bx, bz, 18, 12);
      }
    }
    // trees, planters, market stalls, wayfinding
    const trunk = new THREE.MeshStandardMaterial({ color: 0x4a3928, roughness: .95 });
    const leaf = new THREE.MeshStandardMaterial({ color: 0x3b5431, roughness: .95 });
    for (let i = 0; i < 5; i++) for (const side of [-1, 1]) {
      const tx = sx + side * 12, tz = ez - 36 - i * 14;
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(.26, .34, 3.4, 8), trunk); tr.position.set(tx, 1.7, tz); this.scene.add(tr);
      const cr = new THREE.Mesh(new THREE.SphereGeometry(1.8, 8, 6), leaf); cr.position.set(tx, 4.1, tz); this.scene.add(cr);
      this.box(2.6, .3, 2.6, tx, .15, tz, stone, false);
    }
    for (let i = 0; i < 2; i++) {
      const mx = sx + (i ? -16 : 16), mz = ez - 38;
      for (const dx of [-2.5, 2.5]) for (const dz of [-1.4, 1.4]) this.box(.12, 2.4, .12, mx + dx, 1.2, mz + dz, wood);
      this.box(6.0, .16, 3.2, mx, 2.5, mz, new THREE.MeshStandardMaterial({ color: i ? 0x315b57 : 0x8f3f2f, roughness: .85 }));
      this.box(4.2, .75, 1.4, mx, .55, mz, wood);
      this.collision.addBox(mx, mz, 6.2, 3.4);
    }
    const totem = textBoard([{ text: '陈家祠 →', size: 60, color: '#2a2119', weight: 700 }, { text: 'CHEN CLAN ACADEMY', size: 24, color: '#5a4a38' }], 640, 200, '#ded1b4');
    for (const tx of [sx - 9, sx + 9]) {
      this.box(.18, 3.2, .18, tx, 1.6, ez - 22, wood);
      const tm = new THREE.Mesh(new THREE.PlaneGeometry(2.6, .8), new THREE.MeshBasicMaterial({ map: totem }));
      tm.position.set(tx, 3.0, ez - 21.86); this.scene.add(tm);
    }
    this.landmarkAt = new THREE.Vector3(sx, 0.18, sz + 38);
  }

  /** The 1:1 compound is not flat: courtyards ~0.2, hall terraces 0.63, hall floors ~1.1.
   *  Sample lazily: one downward ray per 1.5 m cell, cached, so loading costs nothing. */
  private cjcGround(px: number, pz: number): number | null {
    const sx = this.cjcSite.x, sz = this.cjcSite.y, cell = 1.5;
    if (Math.abs(px - sx) > 32 || pz > this.cjcPlane + 10 || pz < sz - 44) return null;
    const fx = (px - (sx - 32)) / cell, fz = (pz - (sz - 44)) / cell;
    const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
    const at = (i: number, j: number) => this.cjcSample(i, j);
    const a = at(ix, iz), b = at(ix + 1, iz), c = at(ix, iz + 1), d = at(ix + 1, iz + 1);
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  }

  private cjcSample(ix: number, iz: number): number {
    const key = ix * 1000 + iz;
    const hitY = this.cjcCache.get(key);
    if (hitY !== undefined) return Number.isNaN(hitY) ? 0.2 : hitY;
    const cell = 1.5;
    const x = this.cjcSite.x - 32 + ix * cell, z = this.cjcSite.y - 44 + iz * cell;
    const origin = new THREE.Vector3(x, 2.6, z), down = new THREE.Vector3(0, -1, 0);
    this.cjcRay.set(origin, down); this.cjcRay.far = 2.5;
    const hit = this.cjcRay.intersectObjects(this.cjcMeshes, false)[0];
    const y = hit ? hit.point.y : NaN;
    this.cjcCache.set(key, y);
    return Number.isNaN(y) ? 0.2 : y;
  }

  private async buildXilangPlaza(ex: number, ez: number) {
    const sx = ex + 40, sz = ez - 95;
    const ax = sx + 18;
    const hide = new THREE.Box3(new THREE.Vector3(sx - 130, -30, ez - 255), new THREE.Vector3(sx + 130, 80, ez - 10));
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh || !m.geometry) return;
      m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld);
      const c = bb.getCenter(new THREE.Vector3());
      if (hide.containsPoint(c)) { m.visible = false; hidden.push(m); }
    });
    const plazaMat = new THREE.MeshStandardMaterial({ color: 0x8d897d, roughness: 0.93 });
    const plaza = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), plazaMat);
    plaza.rotation.x = -Math.PI / 2; plaza.position.set(sx, 0.12, ez - 125); plaza.receiveShadow = true; this.scene.add(plaza);
    // central visitor avenue from the street to the factory gate
    const avenueMat = new THREE.MeshStandardMaterial({ color: 0x9a958a, roughness: 0.9 });
    for (const [w, d, x, z] of [[16, 74, ax, ez - 42], [10, 26, ax, sz + 46]] as const) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), avenueMat); p.rotation.x = -Math.PI / 2; p.position.set(x, 0.16, z); p.receiveShadow = true; this.scene.add(p);
    }
    // full-scale Steel site, no scaling
    const glb = await this.ctx.assets.gltf('/assets/export/landmarks/Steel.glb');
    const site = glb.scene.clone(true);
    site.position.set(sx, 0.18, sz);
    site.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    this.scene.add(site);
    // collision: factory shell with the south collapsed entrance, columns, machines, furnaces, stoves, chimney, trestle, pond
    const c = this.collision;
    // remove stale city walls under the new plaza; only built objects should collide
    c.filterSegments((s) => {
      const mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2;
      return !(mx > sx - 135 && mx < sx + 135 && mz > ez - 260 && mz < ez - 10);
    });
    const x0 = sx - 2, x1 = sx + 38, z0 = sz + 4, z1 = sz + 32;
    c.addSegment(x0, z0, x1, z0); c.addSegment(x1, z0, x1, z1); c.addSegment(x0, z0, x0, z1);
    c.addSegment(x0, z1, sx + 10, z1); c.addSegment(sx + 22, z1, x1, z1);
    for (const cx of [3, 13, 23, 33]) for (const cz of [9, 18, 27]) c.addBox(sx + cx, sz + cz, 1.1, 1.1);
    for (const [cx, cz, w, d] of [[8, 22, 5, 3], [16, 14, 4, 4], [26, 26, 4.5, 2.8], [30, 26, 5, 3], [28, 22, 6, 3.2]] as const) c.addBox(sx + cx, sz + cz, w, d);
    c.addBox(sx, sz - 5, 18, 18);
    for (const cz of [12, -4, -20, -34]) c.addBox(sx - 42, sz + cz, 13.2, 13.2);
    c.addBox(sx - 55, sz + 12, 7, 7);
    c.addBox(sx + 44, sz - 36, 7, 7);
    for (const tx of [36.4, 55.6]) for (const tz of [-28, -18, -8, 2, 12, 22, 30]) c.addBox(sx + tx, sz + tz, 2.2, 2.2);
    const pond: [number, number][] = [];
    for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2; pond.push([sx - 14.4 + 14.5 * Math.cos(a), sz + 28.7 + 8.3 * Math.sin(a)]); }
    c.addPolygon(pond, true);
    c.addSegment(sx - 300, ez - 360, sx + 300, ez - 360);
    c.addSegment(sx - 300, ez - 360, sx - 300, ez + 60);
    c.addSegment(sx + 300, ez - 360, sx + 300, ez + 60);
    // surrounding urban edge: simple concrete blocks with window bands, so the 260m plaza is not empty
    const facade = new THREE.MeshStandardMaterial({ color: 0x9b978c, roughness: 0.9 });
    const win = new THREE.MeshStandardMaterial({ color: 0x334047, roughness: 0.35, metalness: 0.1 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x26353b, roughness: 0.16, metalness: 0.35, transparent: true, opacity: 0.82 });
    const rust = new THREE.MeshStandardMaterial({ color: 0x6d4a30, roughness: 0.82, metalness: 0.25 });
    const awning = [0x8c3b2a, 0x315b57, 0xa77b32, 0x5b4c3b];
    const shopNames = ['西塱五金', '广钢记忆', '芳村凉茶', '钢铁书店', '工人饭堂', '西塱士多', '机修铺', '旧物仓', '冰室', '花地杂货', '红砖咖啡', '钢城面包'];
    let shopIdx = 0;
    const shopSign = (label: string, x: number, z: number, ry: number, w: number) => {
      const tex = textBoard([{ text: label, size: 64, color: '#f1dfb6', weight: 700 }], 640, 150, '#24201a');
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: false, toneMapped: false });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.234), mat);
      sign.position.set(x, 4.35, z); sign.rotation.y = ry; this.scene.add(sign);
    };
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const bx = sx + side * 118, bz = ez - 38 - i * 34, h = 18 + ((i * 7) % 13);
        this.box(14, h, 24, bx, h / 2, bz, facade);
        for (const yy of [h * .34, h * .50, h * .66, h * .82]) {
          this.box(.12, .72, 20, bx + side * 7.03, yy, bz, win, false);
          this.box(.12, .72, 20, bx - side * 7.03, yy, bz, win, false);
        }
        this.box(14.6, .55, 24.6, bx, h + .10, bz, new THREE.MeshStandardMaterial({ color: 0x6f6a61, roughness: .9 }), false);
        const inward = -side;
        const fx = bx + inward * 7.06;
        this.box(.10, 3.0, 20.5, fx, 1.7, bz, glass, false);
        this.box(2.2, .16, 21.0, fx + inward * 1.0, 3.35, bz, new THREE.MeshStandardMaterial({ color: awning[shopIdx % awning.length], roughness: 0.85 }));
        for (const zz of [-7, -3.5, 0, 3.5, 7]) this.box(.16, 3.2, .16, fx + inward * .10, 1.8, bz + zz, rust);
        this.box(.20, .28, 21.2, fx + inward * .10, 3.10, bz, rust, false);
        shopSign(shopNames[shopIdx % shopNames.length], fx + inward * .18, bz, inward > 0 ? Math.PI / 2 : -Math.PI / 2, 8.2);
        shopIdx++;
      }
    }
    for (let i = 0; i < 7; i++) {
      const bx = sx - 96 + i * 32, h = 15 + ((i * 9) % 12);
      this.box(22, h, 16, bx, h / 2, ez - 242, facade);
      for (const yy of [h * .34, h * .50, h * .66, h * .82]) {
        this.box(18, .72, .12, bx, yy, ez - 233.96, win, false);
        this.box(18, .72, .12, bx, yy, ez - 250.04, win, false);
      }
      this.box(22.6, .55, 16.6, bx, h + .10, ez - 242, new THREE.MeshStandardMaterial({ color: 0x6f6a61, roughness: .9 }), false);
      const fz = ez - 233.9;
      this.box(18.5, 3.0, .10, bx, 1.7, fz, glass, false);
      this.box(19.5, .16, 2.0, bx, 3.35, fz + 1.0, new THREE.MeshStandardMaterial({ color: awning[shopIdx % awning.length], roughness: 0.85 }));
      for (const xx of [-8, -4, 0, 4, 8]) this.box(.16, 3.2, .16, bx + xx, 1.8, fz - .06, rust);
      shopSign(shopNames[shopIdx % shopNames.length], bx, fz + .15, 0, 9.0);
      shopIdx++;
    }
    // decorative low-rise warehouses/workshops fill the empty lots; solid but not part of the walkable site
    const brick = new THREE.MeshStandardMaterial({ color: 0x7c4c37, roughness: 0.93 });
    const roof = new THREE.MeshStandardMaterial({ color: 0x4e5553, roughness: 0.8, metalness: 0.25 });
    const warehouse = (cx: number, cz: number, w: number, d: number, h: number, name: string, across = false) => {
      this.box(w, h, d, cx, h / 2, cz, brick);
      this.collision.addBox(cx, cz, w, d);
      // sawtooth roof
      const n = 4, sw = w / n;
      for (let i = 0; i < n; i++) {
        const rx = cx - w / 2 + sw * (i + .5);
        const r = new THREE.Mesh(new THREE.BoxGeometry(sw * 1.18, .16, d + 1.0), roof);
        r.position.set(rx, h + .45, cz); r.rotation.z = .36; r.castShadow = true; this.scene.add(r);
      }
      this.box(w + .6, .5, .35, cx, h + .9, cz + d / 2 + .1, roof);
      // front roller door, windows, sign
      const fz = cz + d / 2 + .08;
      this.box(Math.min(5.2, w * .32), 3.1, .12, cx - w * .18, 1.62, fz, rust);
      this.box(Math.min(4.6, w * .28), .16, .18, cx - w * .18, 3.28, fz, roof, false);
      for (let yy of [h * .48, h * .66]) for (let i = 0; i < 4; i++) this.box(w * .12, .55, .10, cx - w * .30 + i * w * .18, yy, fz, glass, false);
      const st = textBoard([{ text: name, size: 44, color: '#1f1a14', weight: 700 }], 600, 120, '#d7c9a9');
      const sm = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(8.0, w * .42), 1.25), new THREE.MeshBasicMaterial({ map: st }));
      sm.position.set(cx + w * .18, h * .78, fz + .02); this.scene.add(sm);
      // side windows
      for (const side of [-1, 1]) for (let yy of [h * .45, h * .63]) this.box(.10, .55, d * .62, cx + side * (w / 2 + .03), yy, cz, glass, false);
      // roof vent
      this.box(1.5, 1.6, 1.5, cx + w * .28, h + 1.2, cz - d * .2, rust);
      if (across) this.box(w + 1.0, .35, d + 1.0, cx, .18, cz, new THREE.MeshStandardMaterial({ color: 0x8e897d, roughness: .95 }), false);
    };
    warehouse(ax - 58, ez - 38, 26, 15, 8.5, '广钢机修车间');
    warehouse(ax + 58, ez - 44, 24, 15, 8.0, '西塱仓储');
    warehouse(sx - 103, ez - 142, 28, 18, 9.0, '芳村五金仓');
    warehouse(sx + 103, ez - 158, 26, 17, 8.5, '钢城物流');
    warehouse(ax + 52, ez + 32, 30, 18, 9.5, '花地湾建材市场', true);
    warehouse(ax - 66, ez + 30, 30, 18, 9.0, '芳村物流仓', true);
    warehouse(ax + 12, ez + 48, 26, 16, 8.2, '广钢展销厅', true);
    warehouse(sx - 88, ez - 202, 32, 20, 10.0, '旧厂文创仓');
    warehouse(sx + 84, ez - 210, 28, 18, 9.4, '钢城设备库');
    // street-side gate + sign
    for (const gx of [-6, 6]) { this.box(.5, 4.2, .5, ax + gx, 2.1, ez - 10, rust); c.addDisc(ax + gx, ez - 10, .27); }
    this.box(12.5, .40, .5, ax, 4.2, ez - 10, rust);
    const plateMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.85, metalness: 0.35 });
    this.box(8.8, 1.8, .22, ax, 5.0, ez - 10, plateMat);
    for (const bx of [-4.1, 4.1]) for (const by of [4.25, 5.75]) this.box(.16, .16, .28, ax + bx, by, ez - 9.96, rust);
    const chars = ['广', '钢', '遗', '址'];
    chars.forEach((ch, i) => {
      const tex = textBoard([{ text: ch, size: 200, color: '#d8b16a', weight: 700 }], 256, 256, 'rgba(0,0,0,0)');
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 1.45), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }));
      mesh.position.set(ax - 2.55 + i * 1.7, 5.02, ez - 9.86); this.scene.add(mesh);
      const back = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 1.45), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.35, color: 0x120a06, toneMapped: false }));
      back.position.set(ax - 2.55 + i * 1.7 - .02, 4.98, ez - 9.84); this.scene.add(back);
    });
    const subTex = textBoard([{ text: 'STEELWORKS · 260m 工业遗址广场', size: 44, color: '#c9b58c' }], 900, 96, 'rgba(0,0,0,0)');
    const sub = new THREE.Mesh(new THREE.PlaneGeometry(6.0, .64), new THREE.MeshBasicMaterial({ map: subTex, transparent: true, toneMapped: false }));
    sub.position.set(ax, 4.12, ez - 9.86); this.scene.add(sub);
    // lamps along the avenue
    for (let i = 0; i < 6; i++) {
      const lz = ez - 18 - i * 12;
      for (const gx of [-9, 9]) {
        this.box(.12, 4.2, .12, ax + gx, 2.1, lz, rust);
        this.box(1.2, .12, .12, ax + gx, 4.2, lz, rust);
      }
    }
    // plaza furnishing: heritage rails, trees, planters, benches, kiosk
    const railMat = new THREE.MeshStandardMaterial({ color: 0x3b3731, roughness: 0.55, metalness: 0.55 });
    const sleeperMat = new THREE.MeshStandardMaterial({ color: 0x4b4032, roughness: 0.9 });
    for (const rx of [-0.72, 0.72]) this.box(.10, .06, 52, ax + rx, .22, ez - 37, railMat, false);
    for (let i = 0; i < 18; i++) this.box(2.0, .06, .22, ax, .19, ez - 14 - i * 2.9, sleeperMat, false);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3e5634, roughness: 0.95 });
    const treeGeo = new THREE.SphereGeometry(1, 8, 6);
    const pitMat = new THREE.MeshStandardMaterial({ color: 0x6e6760, roughness: .95 });
    for (let i = 0; i < 6; i++) {
      for (const side of [-1, 1]) {
        const tx = ax + side * 12, tz = ez - 24 - i * 14;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.28, .36, 3.4, 8), trunkMat); trunk.position.set(tx, 1.7, tz); this.scene.add(trunk);
        this.box(2.6, .32, 2.6, tx, .16, tz, pitMat, false);
        this.box(1.9, .06, 1.9, tx, .34, tz, new THREE.MeshStandardMaterial({ color: 0x3f3528, roughness: 1 }), false);
        const crown = new THREE.Mesh(treeGeo, leafMat); crown.position.set(tx, 3.8, tz); crown.scale.set(1.8, 1.5, 1.8); this.scene.add(crown);
      }
    }
    const planterMat = new THREE.MeshStandardMaterial({ color: 0x777066, roughness: 0.9 });
    for (let i = 0; i < 4; i++) {
      const pz = ez - 26 - i * 16;
      for (const side of [-1, 1]) this.box(4.0, .55, 1.1, ax + side * 8.2, .28, pz, planterMat, false);
    }
    const benchMat = new THREE.MeshStandardMaterial({ color: 0x5d4b35, roughness: 0.9 });
    for (const [bx, bz, ry] of [[ax - 10, ez - 32, 0], [ax + 10, ez - 46, Math.PI]] as const) {
      for (const off of [-1.2, 1.2]) this.box(.10, .45, .45, bx + Math.cos(ry) * off, .23, bz - Math.sin(ry) * off, benchMat);
      this.box(3.0, .10, .62, bx, .48, bz, benchMat);
      this.box(3.0, .55, .08, bx, .78, bz - .28, benchMat);
    }
    this.box(5.2, 3.0, 3.2, ax - 24, 1.5, ez - 18, facade);
    this.box(5.8, .25, 3.8, ax - 24, 3.1, ez - 18, new THREE.MeshStandardMaterial({ color: 0x2c2a25, roughness: 0.8 }));
    // weekend market, industrial exhibits, wayfinding and a small crowd
    const canopyCols = [0x8f3f2f, 0x2f5f58, 0xa5792e, 0x4c5a36];
    for (let i = 0; i < 4; i++) {
      const mx = ax + (i % 2 ? -22 : 22), mz = ez - 34 - Math.floor(i / 2) * 15;
      const cm = new THREE.MeshStandardMaterial({ color: canopyCols[i], roughness: 0.85 });
      for (const dx of [-2.2, 2.2]) for (const dz of [-1.3, 1.3]) this.box(.10, 2.5, .10, mx + dx, 1.25, mz + dz, rust);
      this.box(5.6, .16, 3.2, mx, 2.55, mz, cm);
      this.collision.addBox(mx, mz, 5.8, 3.4);
      this.box(4.2, .75, 1.5, mx, .55, mz - .2, benchMat);
      this.box(1.1, .6, 1.1, mx - 1.5, .45, mz + .5, new THREE.MeshStandardMaterial({ color: 0x6e5434, roughness: .9 }));
      const st = textBoard([{ text: i % 2 ? '西塱旧物' : '钢城小食', size: 48, color: '#2a2119', weight: 700 }], 512, 128, '#e5d4aa');
      const sm = new THREE.Mesh(new THREE.PlaneGeometry(3.0, .75), new THREE.MeshBasicMaterial({ map: st }));
      sm.position.set(mx, 2.9, mz + 1.62); this.scene.add(sm);
    }
    // old ore cart
    const cartX = ax + 5.5, cartZ = ez - 60;
    this.box(3.2, 1.1, 1.6, cartX, 1.05, cartZ, rust);
    this.box(3.4, .18, 1.8, cartX, 1.68, cartZ, new THREE.MeshStandardMaterial({ color: 0x3b2b1f, roughness: .9 }));
    for (const dx of [-1.0, 1.0]) for (const dz of [-.75, .75]) {
      const wh = new THREE.Mesh(new THREE.CylinderGeometry(.38, .38, .14, 10), railMat);
      wh.rotation.x = Math.PI / 2; wh.position.set(cartX + dx, .55, cartZ + dz); this.scene.add(wh);
    }
    for (let i = 0; i < 8; i++) this.box(.3 + (i % 3) * .15, .3, .28, cartX - .8 + (i % 4) * .5, 1.85, cartZ + (i % 2 ? .3 : -.3), new THREE.MeshStandardMaterial({ color: 0x4a3d31, roughness: 1 }), false);
    // leaning gear + pipe stack
    const gear = new THREE.Mesh(new THREE.TorusGeometry(1.5, .18, 8, 24), rust); gear.position.set(ax - 19, 1.7, ez - 76); gear.rotation.y = .25; this.scene.add(gear);
    for (let i = 0; i < 6; i++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(.18, 2.6, .12), rust); sp.position.copy(gear.position); sp.rotation.z = i / 6 * Math.PI; this.scene.add(sp); }
    for (const [px, py, pz] of [[ax - 14, .55, ez - 86], [ax - 13.4, .85, ez - 86], [ax - 14.5, .45, ez - 86]] as const) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(.35, .35, 5.0, 12), rust); pipe.rotation.z = Math.PI / 2; pipe.position.set(px, py, pz); this.scene.add(pipe);
    }
    // physical wayfinding totems
    const totem = (tx: number, tz: number, title: string, sub: string, ry = 0) => {
      this.box(.22, 3.6, .22, tx, 1.8, tz, rust);
      const tex = textBoard([{ text: title, size: 58, color: '#1f1a14', weight: 700 }, { text: sub, size: 24, color: '#4b4032' }], 640, 220, '#ded1b4');
      const sm = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.0), new THREE.MeshBasicMaterial({ map: tex }));
      sm.position.set(tx, 3.15, tz + .13); sm.rotation.y = ry; this.scene.add(sm);
    };
    totem(ax + 9.5, ez - 22, '厂区入口 →', 'STEELWORKS');
    totem(ax - 9.5, ez - 36, '高炉遗址 →', 'BLAST FURNACE');
    totem(ax + 9.5, ez - 56, '← 市集 / 水塘', 'MARKET · POND');
    // a few people around the market and the gate
    for (let i = 0; i < 8; i++) {
      const c = new Character(outfitFor(i % 3 === 0 ? 'tourist' : 'passenger', 120 + i), 120 + i);
      const px = ax + (i % 2 ? -1 : 1) * (8 + (i % 4) * 3), pz = ez - 24 - i * 5;
      c.position.set(px, .18, pz); c.rotation.y = Math.random() * Math.PI * 2; c.activity = 'idle';
      c.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      this.scene.add(c); this.people.push(c);
    }
    this.landmarkAt = new THREE.Vector3(ax, 0.18, sz + 38);
  }

  private box(w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, cast = true) {
    if (!this.staticRoot) { this.staticRoot = new THREE.Group(); this.staticRoot.name = 'static_root'; this.scene.add(this.staticRoot); }
    if (!this.staticUnitBox) this.staticUnitBox = new THREE.BoxGeometry(1, 1, 1);
    const o = new THREE.Mesh(this.staticUnitBox, m); o.scale.set(w, h, d); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; this.staticRoot.add(o); return o;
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
    const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 0.6), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '出站 · ' + this.stationName.zh.replace('站',''), size: 46, color: '#f5f2e5', weight: 700 }, { text: 'EXIT · ' + this.stationName.en, size: 18, color: '#cbd8d4' }], 768, 180, '#2f5360'), roughness: 0.6 }));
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
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 0.8), new THREE.MeshStandardMaterial({ map: textBoard([{ text: this.stationName.zh + ' · 1号线', size: 68, color: '#eef0e9', weight: 700 }, { text: this.stationName.en + ' · LINE 1', size: 22, color: '#b9c2c3' }], 1024, 200, '#27343d'), roughness: 0.65 }));
    sign.position.set(o.x, 3.3, z + 30); s.add(sign);
    for (const zz of [4, 10, 16, 22, 28]) {
      this.box(22, 0.06, 0.2, o.x, 5.44, z + zz, new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xffe6b8, emissiveIntensity: 1.3 }), false);
      const l = new THREE.PointLight(0xffe8c8, 2.6, 11, 1.8); l.position.set(o.x, 4.8, z + zz); s.add(l);
    }
    for (const x of [-13.45, 13.45]) {
      this.box(0.08, 1.15, 32, o.x + x, 0.62, z + 17, new THREE.MeshStandardMaterial({ color: 0x52676b, roughness: 0.8 }), false);
      for (const zz of [5, 14, 23, 30]) {
        const ad = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.55), new THREE.MeshStandardMaterial({ map: textBoard([{ text: zz === 14 ? this.stationName.zh.replace('站','') + ' · 岭南建筑' : '广州地铁 1号线', size: 46, color: '#f1ead8', weight: 700 }, { text: zz === 14 ? 'CHEN CLAN ACADEMY' : 'GUANGZHOU METRO LINE 1', size: 16, color: '#c7bca8' }], 768, 300, '#315246'), roughness: 0.6, side: THREE.DoubleSide }));
        ad.position.set(o.x + x + (x < 0 ? 0.06 : -0.06), 2.25, z + zz); ad.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; s.add(ad);
      }
    }
    const hallName = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 0.75), new THREE.MeshStandardMaterial({ map: textBoard([{ text: this.stationName.zh + ' · 站厅', size: 62, color: '#f4f1e6', weight: 700 }, { text: this.stationName.en + ' · CONCOURSE', size: 20, color: '#c8d4d2' }], 1024, 200, '#294a57'), roughness: 0.6, side: THREE.DoubleSide }));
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
    // platform train-arrival board
    if (!this.boardCanvas) {
      const c = document.createElement('canvas'); c.width = 1024; c.height = 280; this.boardCanvas = c;
      this.boardTex = new THREE.CanvasTexture(c); this.boardTex.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 2.3), new THREE.MeshStandardMaterial({ map: this.boardTex, roughness: 0.5, emissive: 0x222222, emissiveMap: this.boardTex, emissiveIntensity: 0.35 }));
      m.position.set(o.x - 8, -4.2, o.z); m.rotation.y = -Math.PI / 2; this.boardMesh = m; s.add(m);
    }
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
    kit.position.set(o.x - 72.3, this.deckY, o.z);
    s.add(kit);
    this.trainZ = o.z + 6.8;
    if (this.trainRoot) {
      this.trainStopX = o.x - 72.3;
      this.trainRoot.position.set(this.trainStopX - 160, this.deckY, this.trainZ);
      this.trainRoot.visible = false;
      s.add(this.trainRoot);
      // platform screen doors between platform and train
      const psdZ = this.trainZ - 1.5;
      for (let x = o.x - 58; x <= o.x + 8; x += 4.2) {
        this.box(0.16, 2.9, 0.16, x, -7.2, psdZ, new THREE.MeshStandardMaterial({ color: 0xe2a92a, roughness: 0.35, metalness: 0.55 }), false);
        this.box(3.8, 0.18, 0.16, x + 2.0, -5.7, psdZ, new THREE.MeshStandardMaterial({ color: 0x3f4a4c, roughness: 0.35, metalness: 0.6 }), false);
        this.box(3.7, 2.5, 0.04, x + 2.0, -7.0, psdZ, new THREE.MeshStandardMaterial({ color: 0xdfeaea, roughness: 0.52, metalness: 0.0, transparent: true, opacity: 0.14, depthWrite: false }), false);
        this.box(0.07, 2.5, 0.08, x + 2.0, -7.0, psdZ + 0.04, new THREE.MeshStandardMaterial({ color: 0xe2a92a, roughness: 0.35, metalness: 0.55 }), false);
        this.box(3.8, 0.07, 0.09, x + 2.0, -5.78, psdZ + 0.04, new THREE.MeshStandardMaterial({ color: 0x9aa6a1, roughness: 0.3, metalness: 0.7 }), false);
      }
      this.box(66, 0.12, 0.1, o.x - 25, -5.68, psdZ + 0.08, new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.5 }), false);
      if (this.carTemplate) {
        const car = this.carTemplate.clone(true); car.position.set(o.x - 18, this.deckY, this.trainZ); this.carGroup = car; car.visible = false; s.add(car);
      // 广州地铁 1 号线涂装：奶黄车身 + 红色腰带（按包围盒挑出车体主网格重新上色）
      try {
        let main: THREE.Mesh | null = null, best = 0;
        const box = new THREE.Box3(), size = new THREE.Vector3();
        const bodyM = new THREE.MeshStandardMaterial({ color: 0xd8b02f, roughness: 0.82, metalness: 0.0 });   // 更饱和的奶黄（1 号线）
        const bandM = new THREE.MeshStandardMaterial({ color: 0xa30d22, roughness: 0.7 });
        (car as THREE.Object3D).traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          box.setFromObject(m); box.getSize(size);
          const v = size.x * size.y * size.z;
          if (v > best) { best = v; main = m; }
        });
        if (main) {
          (main as THREE.Mesh).material = bodyM;
          box.setFromObject(main); box.getSize(size);
          // 两侧红色腰带
          for (const sgn of [-1, 1]) {
            const band = new THREE.Mesh(new THREE.BoxGeometry(size.x * 0.96, 0.52, 0.10), bandM);
            band.position.set(0, 0.35, sgn * (size.z / 2 + 0.01));
            (main as THREE.Mesh).parent?.add(band);
          }
        }
      } catch (e) { /* 涂装可选 */ }
      // 第二方向列车（对向），z 偏移 -7m，相位错开
      try {
        const car2 = (this as any).carTemplate ? (this as any).carTemplate.clone(true) : null;
        if (car2) {
          car2.position.set(o.x - 18, this.deckY, this.trainZ - 7);
          (this as any).carGroup2 = car2;
          car2.visible = false;
          s.add(car2);
          (this as any).trainState2 = 'waiting';
          (this as any).trainCountdown2 = 90;
        }
      } catch (e) { /* 第二组车厢可选 */ }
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
      const tx = o.x - 18, tz = this.trainZ;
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
      const y = this.deckY + ((this.groundStation ? 0.45 : 0) - this.deckY) * t0;
      this.box(0.55, 0.18, 4.2, sx0 + (sx1 - sx0) * t0, y + 0.09, o.z, new THREE.MeshStandardMaterial({ color: 0xb8b4aa, roughness: 0.8 }), false);
    }
    if (!this.handrailTex) { const c = document.createElement('canvas'); c.width = 64; c.height = 8; const g = c.getContext('2d')!; g.fillStyle = '#6e7370'; g.fillRect(0, 0, 64, 8); g.fillStyle = '#d7b25a'; g.fillRect(0, 0, 10, 8); const tx = new THREE.CanvasTexture(c); tx.wrapS = THREE.RepeatWrapping; tx.repeat.set(6, 1); this.handrailTex = tx; }
    const topY = this.groundStation ? 0.45 : 0; const drop = topY - this.deckY; const midY = (topY + this.deckY) / 2;
    const stairLen = Math.hypot(11, drop); const stairAng = Math.atan2(drop, 11);
    for (const z of [-2.25, 2.25]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(stairLen, 0.1, 0.12), new THREE.MeshStandardMaterial({ color: 0x6e7370, roughness: 0.4, metalness: 0.6, map: this.handrailTex, emissive: 0x2a2210, emissiveIntensity: 0.3 }));
      rail.position.set(o.x + 5.5, midY + 0.95, o.z + z); rail.rotation.z = stairAng; s.add(rail);
      const belt = new THREE.Mesh(new THREE.BoxGeometry(stairLen, 0.14, 0.06), new THREE.MeshStandardMaterial({ color: 0x1b1d1c, roughness: 0.85, map: this.handrailTex, emissive: 0x2a2210, emissiveIntensity: 0.25 }));
      belt.position.set(o.x + 5.5, midY + 1.03, o.z + z); belt.rotation.z = stairAng; s.add(belt);
      if (!this.groundStation) this.box(stairLen, 1.0, 0.12, o.x + 5.5, midY + 0.45, o.z + z, new THREE.MeshPhysicalMaterial({ color: 0xa7ccd5, roughness: 0.1, transparent: true, opacity: 0.25 }), false);
    }
    if (!this.groundStation) {
      // underground stair shaft: walls/ceiling hide the city ground underside
      for (const z of [-2.55, 2.55]) this.box(11.2, 8.8, 0.18, o.x + 5.5, -4.25, o.z + z, new THREE.MeshStandardMaterial({ color: 0xbdb5a7, roughness: 0.85 }), false);
      this.box(9.0, 0.16, 5.4, o.x + 4.5, -0.2, o.z, new THREE.MeshStandardMaterial({ color: 0x343b3d, roughness: 0.8 }), false);
      for (const x of [o.x + 1.5, o.x + 5, o.x + 8.5]) { const l = new THREE.PointLight(0xffe8c8, 4, 8, 1.6); l.position.set(x, 1.2, o.z); s.add(l); this.box(0.6, 0.05, 0.2, x, -0.35, o.z, new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffe1ac, emissiveIntensity: 1.6 }), false); }
    }
    // moving handrail markers: same speed as the escalator carry
    for (const zz of [-2.3, 2.3]) for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.04, 0.08), new THREE.MeshStandardMaterial({ color: 0xffe3a8, emissive: 0xffc56e, emissiveIntensity: 1.1 }));
      const t0 = i / 5; m.position.set(o.x + 11 * t0, this.deckY + ((this.groundStation ? 0.45 : 0) - this.deckY) * t0 + 0.9, o.z + zz); s.add(m); this.handrailMarkers.push(m);
    }
    // street-side portal
    for (const x of [o.x + 10.6]) for (const z of [-2.6, 2.6]) this.box(0.35, 4.2, 0.35, x, 2.1, o.z + z, new THREE.MeshStandardMaterial({ color: 0xd2c8b6, roughness: 0.8 }));
    this.box(0.35, 0.5, 6.0, o.x + 10.8, 4.0, o.z, new THREE.MeshStandardMaterial({ color: 0xd2c8b6, roughness: 0.8 }));
    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.6, 6.4), new THREE.MeshBasicMaterial({ color: 0x11171a, transparent: true, opacity: 1 }));
    mask.position.set(o.x + 13.0, 1.8, o.z); mask.visible = false; this.scene.add(mask); this.entryMask = null;
    for (const z of [-3.1, 3.1]) this.box(0.35, 3.6, 0.35, o.x + 13.0, 1.8, o.z + z, new THREE.MeshStandardMaterial({ color: 0xb8ad99, roughness: 0.8 }));
    this.box(0.35, 0.35, 6.6, o.x + 13.0, 3.6, o.z, new THREE.MeshStandardMaterial({ color: 0xb8ad99, roughness: 0.8 }));
    const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.6), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '出站 · 中山七路', size: 44, color: '#f5f2e5', weight: 700 }, { text: 'EXIT · ZHONGSHAN 7 RD', size: 18, color: '#cbd8d4' }], 768, 170, '#2f5360'), roughness: 0.6, side: THREE.DoubleSide }));
    exitSign.position.set(o.x + 10.4, 3.3, o.z); exitSign.rotation.y = -Math.PI / 2; s.add(exitSign);
    // collision: platform sides, rear end, stair rails; city collision carries the street
    const tx = o.x - 18, tz = o.z + 6.8;
    this.collision.addSegment(tx - 10, tz - 1.5, tx - 2, tz - 1.5);
    this.collision.addSegment(tx + 2, tz - 1.5, tx + 10, tz - 1.5);
    this.collision.addSegment(tx - 10, tz + 1.05, tx + 10, tz + 1.05);
    this.collision.addSegment(tx - 10, tz - 1.5, tx - 10, tz + 1.05);
    this.collision.addSegment(tx + 10, tz - 1.5, tx + 10, tz + 1.05);
    // 南北两侧各留 16m 缺口（通往地标），x=o.x 的横墙不再封死
    this.collision.addSegment(o.x - 145, o.z - 10.2, o.x - 8, o.z - 10.2);
    this.collision.addSegment(o.x + 8, o.z - 10.2, o.x + 26, o.z - 10.2);
    this.collision.addSegment(o.x - 145, o.z + 10.2, o.x - 8, o.z + 10.2);
    this.collision.addSegment(o.x + 8, o.z + 10.2, o.x + 26, o.z + 10.2);
    this.collision.addSegment(o.x - 145, o.z - 10.2, o.x - 145, o.z + 10.2);
    // a couple of people on the platform
    for (let i = 0; i < 6; i++) {
      const q = new Character(outfitFor(i % 2 ? 'passenger' : 'tourist', 90 + i), 7);
      q.position.set(o.x - 15 - i * 6, this.deckY, o.z + (i % 2 ? 3 : -3));
      q.traverse((obj) => { const m = obj as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); s.add(q); this.people.push(q);
    }
  }

  /** 站名去掉尾字"站"，用于地铁口横牌 */
  private get shortName() { return this.stationName.zh.replace(/站$/, ''); }

  private async loadStreetPBR() {
    const T = this.ctx.assets.texture.bind(this.ctx.assets);
    try {
      this.streetMaps.roadMap = await T('/assets/textures/pbr/asphalt_02_diffuse_2k.webp', { srgb: true, repeat: [48, 3] });
      this.streetMaps.roadNormal = await T('/assets/textures/pbr/asphalt_02_nor_gl_2k.webp', { srgb: false, repeat: [48, 3] });
      this.streetMaps.roadRough = await T('/assets/textures/pbr/asphalt_02_rough_2k.webp', { srgb: false, repeat: [48, 3] });
      this.streetMaps.walkMap = await T('/assets/textures/surfaces/T_Ground_Paving.png', { srgb: true, repeat: [48, 1] });
    } catch { /* keep flat fallbacks */ }
    const facades: Record<string, [string, string]> = {
      CJC: ['T_Fac_Lingnan.png', 'T_Fac_Lingnan_Rough.png'], XMK: ['T_Fac_OldRes.png', 'T_Fac_OldRes_Rough.png'],
      LSLY: ['T_Fac_ResTile.png', 'T_Fac_ResTile_Rough.png'], DSK: ['T_Fac_BrickRed.png', 'T_Fac_BrickRed_Rough.png'],
      TYXL: ['T_Fac_Commercial.png', 'T_Fac_Commercial_Rough.png'], XL: ['T_Fac_Concrete.png', 'T_Fac_Concrete_Rough.png'],
    };
    const pair = facades[this.station] ?? facades.CJC;
    try {
      this.streetMaps.facadeMap = await T('/assets/textures/surfaces/' + pair[0], { srgb: true, repeat: [3, 4] });
      this.streetMaps.facadeRough = await T('/assets/textures/surfaces/' + pair[1], { srgb: false, repeat: [3, 4] });
    } catch { /* flat wall fallback */ }
  }

  private async buildExitStreet(ex: number, ez: number) {
    this.stData = await this.ctx.api.station(this.station);
    const pf = STREET_PROFILES[this.station] ?? STREET_PROFILES.CJC;
    this.streetExitX = ex;
    const rw = pf.road, sw = pf.walk, front = rw / 2 + sw + pf.setback;
    const asphalt = new THREE.MeshStandardMaterial({ color: this.streetMaps.roadMap ? 0xffffff : 0x3d4244, roughness: 0.92, metalness: 0, map: this.streetMaps.roadMap ?? null, normalMap: this.streetMaps.roadNormal ?? null, roughnessMap: this.streetMaps.roadRough ?? null });
    // 路面往西多铺 42m：原来在 ex-2 处硬生生截断，和站厅地面接出一道"世界的尽头"
    this.box(86, 0.06, rw, ex, 0.19, ez, asphalt, false);
    // 西段人行道同步补齐：否则远处的行人站在虚空上（只有 30m 以东才有道牙）
    for (const side of [-1, 1]) {
      this.box(72, 0.16, sw, ex - 6, 0.24, ez + side * (rw / 2 + sw / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, map: this.streetMaps.walkMap ?? null }), false);
    }
    // continue the road to the horizon instead of ending in mid-air
    this.box(620, 0.06, rw, ex + 340, 0.18, ez, asphalt, false);
    const roadPbr = new THREE.Mesh(new THREE.PlaneGeometry(620, rw), asphalt); roadPbr.rotation.x = -Math.PI / 2; roadPbr.position.set(ex + 340, 0.216, ez); roadPbr.receiveShadow = true; this.scene.add(roadPbr);
    // 人行道向后加宽 6m：原来只有 2m 道牙，建筑几乎贴着车道
    for (const side of [-1, 1]) {
      this.box(620, 0.13, 6, ex + 340, 0.2, ez + side * (rw / 2 + sw + 3), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, map: this.streetMaps.walkMap ?? null }), false);
    }
    for (const side of [-1, 1]) {
      this.box(620, 0.16, sw, ex + 340, 0.24, ez + side * (rw / 2 + sw / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, map: this.streetMaps.walkMap ?? null }), false);
      this.box(620, 0.22, 0.18, ex + 340, 0.34, ez + side * (rw / 2 + 0.08), new THREE.MeshStandardMaterial({ color: 0xd6cdb8, roughness: 0.8 }), false);
    }
    for (let i = 0; i < 8; i++) this.box(3.2, 0.02, 0.16, ex + 4 + i * 5, 0.23, ez, new THREE.MeshStandardMaterial({ color: 0xd8d3c4, roughness: 0.7 }), false);
    for (let i = 0; i < 70; i++) this.box(3.2, 0.02, 0.16, ex + 48 + i * 8, 0.23, ez, new THREE.MeshStandardMaterial({ color: 0xd8d3c4, roughness: 0.7 }), false);
    // 城市天际线：沿整条街两侧每 46m 一栋剪影楼，InstancedMesh 只占 1 个 drawcall。
    // 近处交给细节楼，远处只有轮廓 + 雾，街道两头不会再"突然断掉"
    {
      const mat = new THREE.MeshStandardMaterial({ color: 0x9a958b, roughness: 1 });
      const geo = new THREE.BoxGeometry(1, 1, 1);
      const cols: Array<{ x: number; z: number; w: number; h: number; d: number }> = [];
      for (let x = ex - 300; x <= ex + 700; x += 46) {
        for (const side of [-1, 1]) {
          if (Math.abs(x - ex) < 70) continue;           // 站体与地标附近留给细节楼
          if (this.station === 'LSLY' && side === -1) continue;   // 烈士陵园：北侧整块让给园区
          const seed = ((x % 97) + 97) % 97;
          const h = 14 + (seed % 19);
          cols.push({ x: x + (seed % 9), z: ez + side * (52 + (seed % 14)), w: 16 + (seed % 8), h, d: 14 + (seed % 6) });
        }
      }
      const inst = new THREE.InstancedMesh(geo, mat, cols.length);
      const m4 = new THREE.Matrix4();
      cols.forEach((c, i) => {
        m4.compose(new THREE.Vector3(c.x, c.h / 2, c.z), new THREE.Quaternion(), new THREE.Vector3(c.w, c.h, c.d));
        inst.setMatrixAt(i, m4);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = false; inst.receiveShadow = false;
      this.scene.add(inst);
    }
    // 整条街廊的底层地面：一块铺到底，所有建筑/道具都有落脚点，路也不会"突然断掉"
    {
      const gm = new THREE.Mesh(new THREE.PlaneGeometry(1600, 520), new THREE.MeshStandardMaterial({ color: 0x9d998e, roughness: 0.96 }));
      gm.rotation.x = -Math.PI / 2; gm.position.set(ex + 200, 0.02, ez); gm.receiveShadow = true; this.scene.add(gm);
    }
    const pack = STATION_PACKS[this.station] ?? STATION_PACKS.CJC;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        if (side === -1) continue;
        const bx = ex + 9 + i * pf.bay, bz = ez + side * front;
        const store = ['陈记凉茶', '西关百货', '广府糖水', '老街五金', '同福茶楼'][i % 5];
        const block = buildStationBlock({ ...pack, store, storeSub: store + ' · 老铺' }, { map: this.streetMaps.facadeMap, rough: this.streetMaps.facadeRough });
        block.position.set(bx, 0, bz);
        block.rotation.y = side < 0 ? -Math.PI / 2 : Math.PI / 2;
        block.scale.y = 0.88 + (i % 3) * 0.1;
        this.scene.add(block);
        this.collision.addBox(bx, bz, 10, 7);
      }
    }
    const spec = LANDMARKS[this.station] ?? LANDMARKS.CJC;
    const lx = ex + 9 + 1.5 * pf.bay;
    const FILE: Record<string, string> = { CJC: 'Chenjiaci', XMK: 'Guangxiao', LSLY: 'Martyrs', DSK: 'Dongshan', TYXL: 'Tianhuan', XL: 'Steel' };
    const targetW: Record<string, number> = { CJC: 44, XMK: 114, LSLY: 30, DSK: 28, TYXL: 36, XL: 40 };
    if (this.station === 'XL') {
      await this.buildXilangPlaza(ex, ez);
      this.placeLandmarkGuide();
    } else if (this.station === 'CJC') {
      await this.buildChenjiaciPlaza(ex, ez);
      this.placeLandmarkGuide();
    } else if (this.station === 'LSLY') {
      await this.buildLSLYPark(ex, ez, front, lx);
    } else {
      let lm: THREE.Object3D;
      try {
        const glb = await this.ctx.assets.gltf('/assets/export/landmarks/' + (FILE[this.station] ?? 'Chenjiaci') + '.glb');
        lm = glb.scene.clone(true);
        const bb = new THREE.Box3().setFromObject(lm);
        const size = bb.getSize(new THREE.Vector3());
        const s = Math.min(0.86, (targetW[this.station] ?? 30) / Math.max(1, size.x));
        lm.scale.setScalar(s);
        const sb = new THREE.Box3().setFromObject(lm);
        const center = sb.getCenter(new THREE.Vector3());
        lm.position.set(lx - center.x, 0.18 - sb.min.y, ez - front - sb.max.z - 0.15);
        // 寺院投影开回来：不投影时殿身、檐口、斗拱全是平光，黄昏下整栋糊成一片白
        lm.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = true; } });
         this.scene.add(lm); if (this.station === 'TYXL') lm.visible = false;
        this.tuneLandmarkMaterials(lm);
        this.placeLandmarkGuide();
        // 光孝寺：外挂内装模块（大殿地坪/发光顶棚/展墙）+ 室内灯
        if (this.station === 'XMK') {
          try {
            const gi = await this.ctx.assets.gltf('/assets/export/landmarks/Guangxiao_Interior_Module.glb');
            const inner = gi.scene.clone(true);
            inner.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = false; m.receiveShadow = true; } });
            lm.add(inner);
            lm.updateMatrixWorld(true);
            const ib = new THREE.Box3().setFromObject(inner);
            const ic = ib.getCenter(new THREE.Vector3());
            for (const off of [-8, 0, 8]) {
              const lamp = new THREE.PointLight(0xfff2dc, 120, 28, 1.35);
              lamp.position.set(ic.x + off, ib.min.y + 4.6, ic.z);
              lamp.castShadow = false;
              this.scene.add(lamp);
            }
            this.scene.add(new THREE.HemisphereLight(0xd6e0ee, 0x4a4038, 0.18));
            (this as any).gxInnerAt = ic.toArray();

            // 大门：左右门扇（模型里已切出门洞，门扇原点在铰链）
            // 门扇以 base64 内联，直接 parse：静态路径在 dev/prod 下会被回落到 index.html
            const parseDoor = async (b64: string) => {
              try {
                const bin = atob(b64);
                const buf = new Uint8Array(bin.length);
                for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
                const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
                return await new GLTFLoader().parseAsync(buf.buffer, '');
              } catch (e) { console.warn('[gx-door] parse 失败:', e); return null; }
            };
            const doorL = await parseDoor(GX_DOOR_L);
            const doorR = await parseDoor(GX_DOOR_R);
            if (doorL && doorR) {
              const dg = new THREE.Group();
              dg.add(doorL.scene.clone(true));
              dg.add(doorR.scene.clone(true));
              dg.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
              lm.add(dg);
              lm.updateMatrixWorld(true);
              (this as any).gxDoors = dg;
              (this as any).gxDoorT = 0;                 // 0 关 / 1 开
              (this as any).gxDoorOpen = false;
              const dw = new THREE.Vector3();
              // 用门扇自身位置（dg 本身没有偏移，取子物体才有意义）
              const leaf = dg.children[0] as THREE.Object3D | undefined;
              if (leaf) leaf.getWorldPosition(dw); else dg.getWorldPosition(dw);
              (this as any).gxDoorAt = dw.toArray();
              // 门口通道：清掉门洞正前方与门内范围里的碰撞段，保证能走进去
              const dz0 = dw.z - 2.0, dz1 = dw.z + 6.0;
              this.collision.filterSegments((seg) => {
                const xIn = (v: number) => v > dw.x - 3.6 && v < dw.x + 3.6;
                const zIn = (v: number) => v > dz0 && v < dz1;
                const hit = (xIn(seg.ax) || xIn(seg.bx)) && (zIn(seg.az) || zIn(seg.bz));
                return !hit;
              });
              // 门口交互：E 开 / 关
              this.ctx.interactor.add({
                id: 'gx-door', kind: 'generic',
                position: new THREE.Vector3(dw.x, dw.y + 1.2, dw.z + 6 * s),
                radius: 5.0, needsFacing: false,
                label: () => ((this as any).gxDoorOpen ? 'E 关上殿门' : 'E 推开殿门'),
                onActivate: () => {
                  (this as any).gxDoorOpen = !(this as any).gxDoorOpen;
                  this.ctx.ui.toast((this as any).gxDoorOpen ? '殿门开启' : '殿门关闭', 'ok', 1600);
                },
              });
            }
          } catch { /* 没有内装模块时不影响主流程 */ }
        }
        if (this.station === 'XMK') {
          // 黄昏直射光 2.3 + 环境 0.85 下，寺院的白灰墙和灰瓦会一起过曝成一片白：
          // 固有色压到 0.52/0.50/0.46（略偏暖）、环境反射降到 0.3，保住瓦的灰和木构的红棕
          const dimMat = new Set<THREE.Material>();
          lm.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            for (const raw of (Array.isArray(m.material) ? m.material : [m.material])) {
              const mat = raw as THREE.MeshStandardMaterial;
              if (!mat || dimMat.has(mat)) continue;
              dimMat.add(mat);
              if (mat.color) { mat.color.r *= 0.52; mat.color.g *= 0.50; mat.color.b *= 0.46; }
              mat.envMapIntensity = 0.3;
              mat.needsUpdate = true;
            }
          });
          // 光孝寺：按殿身墙体做碰撞（南面带门洞），坐标为 Blender 世界坐标 × s 后平移到地标原点
          const ox = lx - center.x, oz = ez - front - 0.15 - sb.max.z;
          // 清掉落在寺院占地内的原有街区碰撞，避免“空气墙”和穿模
          const cw = (sb.max.x - sb.min.x) / 2 + 2.0, cd = (sb.max.z - sb.min.z) / 2 + 2.0;
          const ccx = lx, ccz = oz + (sb.min.z + sb.max.z) / 2;
          this.collision.filterSegments((seg) => {
            // 改用"线段包围盒 × 占地矩形"相交判定：只看中点会漏掉横穿院子的长墙，那正是空气墙
            const minx = Math.min(seg.ax, seg.bx), maxx = Math.max(seg.ax, seg.bx);
            const minz = Math.min(seg.az, seg.bz), maxz = Math.max(seg.az, seg.bz);
            return !(maxx > ccx - cw && minx < ccx + cw && maxz > ccz - cd && minz < ccz + cd);
          });
          const GX: Array<[number, number, number, number, number]> = [
            [0, -42, 14, 9, 0.95], [0, 2, 24, 14, 1.2], [-38, -24, 9, 7, 0.75], [-38, -6, 9, 7, 0.75],
            [38, -24, 9, 7, 0.75], [38, -6, 9, 7, 0.75], [-33, 30, 8, 6, 0.65], [-11, 30, 8, 6, 0.65],
            [11, 30, 8, 6, 0.65], [33, 30, 8, 6, 0.65], [-56, 0, 8, 6, 0.65], [56, 0, 8, 6, 0.65],
          ];
          const pads: Array<{ x: number; z: number; hw: number; hd: number; y: number }> = [];
          for (const [bx, by, bw, bd, ph] of GX) {
            const wx = ox + bx * s, wz = oz - by * s;
            const hw = (bw * s) / 2, hd = (bd * s) / 2;
            pads.push({ x: wx, z: wz, hw: ((bw + 1.4) * s) / 2, hd: ((bd + 1.4) * s) / 2, y: 0.18 + ph * s });
            const dw = Math.min(1.7, hw * 0.95);   // 比模型门洞略宽，避免走位卡门框
            this.collision.addSegment(wx - hw, wz + hd, wx - dw, wz + hd);
            this.collision.addSegment(wx + dw, wz + hd, wx + hw, wz + hd);
            // 门洞两侧的短墙向内收 0.15，形成喇叭口，贴着门框走也不会被夹住
            this.collision.addSegment(wx - dw, wz + hd, wx - dw + 0.2, wz + hd - 0.35);
            this.collision.addSegment(wx + dw - 0.2, wz + hd - 0.35, wx + dw, wz + hd);
            this.collision.addSegment(wx - hw, wz - hd, wx + hw, wz - hd);
            this.collision.addSegment(wx - hw, wz - hd, wx - hw, wz + hd);
            this.collision.addSegment(wx + hw, wz - hd, wx + hw, wz + hd);
          }
          (this as any).xmkPads = pads;

          // 院子里的城市几何要跟着碰撞一起清：之前只 filterSegments，街区体块还杵在殿前
          const yard = new THREE.Box3(
            new THREE.Vector3(ccx - cw, -8, ccz - cd),
            new THREE.Vector3(ccx + cw, 80, ccz + cd),
          );
          const keepCity = /road|ground|pavement|sidewalk|kerb|grass|lawn|water|rail|track/i;
          const lmMeshes = new Set<THREE.Object3D>();
          lm.traverse((o) => lmMeshes.add(o));
          this.scene.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh || !m.geometry) return;
            if ((m as unknown as THREE.InstancedMesh).isInstancedMesh) return;
            if (lmMeshes.has(o) || keepCity.test(m.name)) return;
            const b = new THREE.Box3().setFromObject(m);
            const bs = b.getSize(new THREE.Vector3());
            if (bs.x > 60 || bs.z > 60) return;   // 合并过的大地坪/路网保持不动
            if (yard.intersectsBox(b)) m.visible = false;
          });

          // 寺院地坪：只铺到寺院红线内，绝不越到人行道/车道。
          // 以前是 bbox 外扩 5m（2m 余量 + 再加 6m），板压在马路和人行道下面，
          // 顶面又与街面同高（0.18），大面积共面闪烁、边沿还会露出来。
          const plaza = new THREE.MeshStandardMaterial({ color: 0xa8a294, roughness: 0.94 });
          const halfW = (sb.max.x - sb.min.x) / 2, halfD = (sb.max.z - sb.min.z) / 2;
          const pW = halfW * 2 + 1.6;
          const pFar = ccz - halfD - 0.8;
          const pNear = Math.min(ccz + halfD + 0.8, ez - front - 0.05);
          const pD = Math.max(2, pNear - pFar), pCz = (pNear + pFar) / 2;
          const slab = this.box(pW, 0.42, pD, ccx, 0.18 - 0.21, pCz, plaza, false);
          slab.renderOrder = -1;
          const kerb = new THREE.MeshStandardMaterial({ color: 0x8f897c, roughness: 0.9 });
          this.box(pW, 0.30, 0.5, ccx, 0.15, pNear - 0.25, kerb, false);
          this.box(pW, 0.30, 0.5, ccx, 0.15, pFar + 0.25, kerb, false);


          // 周边街坊：复用全线同一套 modularKit（店面、窗、女儿墙、空调机、店招都在）。
          // 西侧 x < ex+72 是站厅（concourseGroup 铺到那里），再摆楼会整栋穿进大厅，所以只补东侧；
          // 北侧贴着寺院东墙用 2 层，南侧沿着既有店铺往东续排，保持街面不断头
          const lowPack = { ...pack, floors: 2, cols: 3 };
          for (const rx of [96, 114, 132]) {
            const bx = ex + rx, bz = ez - front - 0.2;
            const blk = buildStationBlock(lowPack, { map: this.streetMaps.facadeMap, rough: this.streetMaps.facadeRough });
            blk.position.set(bx, 0.18, bz);
            blk.rotation.y = -Math.PI / 2;
            blk.name = 'GX_Ring';
            this.scene.add(blk);
            this.collision.addBox(bx, bz - 4.5, 12, 9);
          }
          for (const rx of [51, 65, 79]) {
            const bx = ex + rx, bz = ez + front + 0.2;
            const blk = buildStationBlock(pack, { map: this.streetMaps.facadeMap, rough: this.streetMaps.facadeRough });
            blk.position.set(bx, 0.18, bz);
            blk.rotation.y = Math.PI / 2;
            blk.name = 'GX_Ring';
            this.scene.add(blk);
            this.collision.addBox(bx, bz + 4.5, 12, 9);
          }
          // 外墙四面（南面留出山门洞口）
          const WH = 65 * s, WD = 45 * s, gate = 9 * s;
          this.collision.addSegment(ox - WH, oz - WD, ox + WH, oz - WD);
          this.collision.addSegment(ox - WH, oz + WD, ox - gate, oz + WD);
          this.collision.addSegment(ox + gate, oz + WD, ox + WH, oz + WD);
          this.collision.addSegment(ox - WH, oz - WD, ox - WH, oz + WD);
          this.collision.addSegment(ox + WH, oz - WD, ox + WH, oz + WD);
        }
        if (this.station === 'CJC') {
          // ground the whole compound on a stone terrace and remove stale city walls from its forecourt
          const w = sb.max.x - sb.min.x, d = sb.max.z - sb.min.z;
          const cx = lx, cz = lm.position.z + (sb.min.z + sb.max.z) / 2;
          this.collision.filterSegments((seg) => {
            const mx = (seg.ax + seg.bx) / 2, mz = (seg.az + seg.bz) / 2;
            return !(Math.abs(mx - cx) < w / 2 + 9 && Math.abs(mz - cz) < d / 2 + 9);
          });
          const stone = new THREE.MeshStandardMaterial({ color: 0x9a9487, roughness: .92 });
          this.box(w + 4.0, .48, d + 4.0, cx, .24, cz, stone, false);
          this.box(w + 2.6, .55, d + 2.6, cx, .52, cz, new THREE.MeshStandardMaterial({ color: 0xaaa294, roughness: .9 }), false);
          lm.position.y += .52;
          this.collision.addBox(cx, cz, w * .88, d * .88);
          // front steps
          for (let i = 0; i < 3; i++) this.box(10 - i * 1.5, .18, 1.0, cx + w / 2 + 0.2 + i * .9, .10 + i * .15, cz, stone, false);
          // stone lions + planters along the frontage
          for (const sz of [-9, 9]) {
            this.box(1.2, .7, 1.5, cx + w / 2 + 1.2, .35, cz + sz, stone);
            const head = new THREE.Mesh(new THREE.SphereGeometry(.55, 8, 6), stone); head.position.set(cx + w / 2 + 1.2, 1.0, cz + sz); this.scene.add(head);
          }
          // low tiled wall extensions so the frontage reads as a compound, not a floating box
          for (const side of [-1, 1]) {
            for (let i = 0; i < 2; i++) {
              const wx = cx + side * (w / 2 + 5 + i * 10);
              this.box(10, 2.6, .6, wx, 1.3, cz - d / 2 + 1, stone, false);
              const rt = new THREE.Mesh(new THREE.BoxGeometry(10.6, .22, 1.6), new THREE.MeshStandardMaterial({ color: 0x3e4848, roughness: .8 }));
              rt.position.set(wx, 2.72, cz - d / 2 + 1); rt.rotation.z = side * .06; this.scene.add(rt);
            }
          }
        }
      } catch {
        lm = spec.build(); lm.position.set(lx, 0.18, ez - front); lm.scale.setScalar(0.86); this.scene.add(lm);
      }
      this.landmarkAt = new THREE.Vector3(lx, 0.18, ez - front + 2.6);

    // 东山洋楼 A：独立一栋（含内厅与楼梯），放在地标东侧
    if (this.station === 'DSK') {
      try {
        const g = await this.ctx.assets.gltf('/models/dsk_yanglouA.glb');
        const yl = g.scene.clone(true);
        const s0 = 1.0;   // 1:1 真实尺度
        const bx = lx + 30, bz = ez - front - 8;
        yl.scale.setScalar(s0);
        yl.position.set(bx, 0.18, bz);
        yl.rotation.y = Math.PI;   // glTF 里正面朝 +Z，转过来面向街道
        yl.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.castShadow = true; m.receiveShadow = true;
          for (const raw of (Array.isArray(m.material) ? m.material : [m.material])) {
            const mat = raw as THREE.MeshStandardMaterial;
            if (!mat || mat.userData.__yl) continue;
            mat.userData.__yl = true;
            if (mat.color) mat.color.multiplyScalar(0.72);
            mat.envMapIntensity = 0.45;
            mat.roughness = Math.max(mat.roughness ?? 0.9, 0.9);
            mat.needsUpdate = true;
          }
        });
        this.scene.add(yl);
        (this as any).yanglouA = {
          x: bx, z: bz,
          hw: 6.2 * s0, hd: 5.2 * s0,
          floors: [0.18 + 4.6 * s0, 0.18 + 8.0 * s0],
          stair: { x0: bx + 2.8 * s0, x1: bx + 6.2 * s0, z0: bz + 1.2 * s0, z1: bz - 4.6 * s0, top: 0.18 + 4.6 * s0 },
        };
        // 外壳碰撞（前墙留门洞）
        const hw = 7.2 * s0, hd = 6.0 * s0;
        this.collision.addSegment(bx - hw, bz - hd, bx - 1.2 * s0, bz - hd);
        this.collision.addSegment(bx + 1.2 * s0, bz - hd, bx + hw, bz - hd);
        this.collision.addSegment(bx - hw, bz - hd, bx - hw, bz + hd);
        this.collision.addSegment(bx + hw, bz - hd, bx + hw, bz + hd);
        this.collision.addSegment(bx - hw, bz + hd, bx + hw, bz + hd);   // 后墙整段
        // 室内灯
        const lamp = new THREE.PointLight(0xfff2dc, 120, 26, 1.3);
        lamp.position.set(bx, 0.18 + 2.4, bz);
        lamp.castShadow = false;
        this.scene.add(lamp);
      } catch (e) { console.warn('[yanglouA]', e); }

      // 洋楼 B：同套做法（2 层 + 直跑楼梯）
      try {
        const gb = await this.ctx.assets.gltf('/models/dsk_yanglouB.glb');
        const yb = gb.scene.clone(true);
        const s1 = 1.0;   // 1:1 真实尺度
        const b2x = lx + 30, b2z = ez - front + 14;
        yb.scale.setScalar(s1);
        yb.position.set(b2x, 0.18, b2z);
        yb.rotation.y = Math.PI;
        yb.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.castShadow = true; m.receiveShadow = true;
          for (const raw of (Array.isArray(m.material) ? m.material : [m.material])) {
            const mat = raw as THREE.MeshStandardMaterial;
            if (!mat || mat.userData.__yl) continue;
            mat.userData.__yl = true;
            if (mat.color) mat.color.multiplyScalar(0.74);
            mat.envMapIntensity = 0.45;
            mat.roughness = Math.max(mat.roughness ?? 0.9, 0.9);
            mat.needsUpdate = true;
          }
        });
        this.scene.add(yb);
        (this as any).yanglouB = {
          x: b2x, z: b2z,
          hw: 9.0 * s1, hd: 5.5 * s1,
          floors: [0.18 + 3.8 * s1, 0.18 + 7.4 * s1, 0.18 + 10.8 * s1],
          stair: { x0: b2x + 4.8 * s1, x1: b2x + 7.0 * s1, z0: b2z + 3.6 * s1, z1: b2z - 4.8 * s1, top: 0.18 + 3.8 * s1 },
          stair2: { x0: b2x + 1.3 * s1, x1: b2x + 3.5 * s1, z0: b2z + 3.6 * s1, z1: b2z - 4.8 * s1, base: 0.18 + 3.8 * s1, top: 0.18 + 7.4 * s1 },
        };
        const lamp = new THREE.PointLight(0xfff2dc, 120, 26, 1.3);
        lamp.position.set(b2x, 0.18 + 2.2, b2z);
        this.scene.add(lamp);

        // 导览：两栋楼的讲解点
        const ayA = (this as any).yanglouA as { x: number; z: number } | undefined;
        this.ctx.interactor.add({
          id: 'yl-a', kind: 'generic',
          position: new THREE.Vector3(ayA ? ayA.x : b2x, 0.9, (ayA ? ayA.z : b2z) + 8.5),
          radius: 4.5, needsFacing: false,
          label: () => 'E 听讲解 · 东山洋楼 A',
          onActivate: () => {
            const L = StationWorld.YL_LINES.A;
            const i = ((this as any).ylLineA ?? -1) + 1;
            (this as any).ylLineA = i;
            const n = this.markYlSeen('A');
            this.ctx.ui.toast(L[i % L.length], 'ok', 5200);
            this.ctx.ui.toast('已参观洋楼 ' + n + '/2', 'info', 2400);
          },
        });
        // 讲解 NPC（人形）：A 楼门前
        try {
          const npcA = new Character(outfitFor('tourist', 731), 7);
          const ax = ayA ? ayA.x : b2x, az = ayA ? ayA.z : b2z;
          npcA.position.set(ax - 2.8, 0.18, az - 9.6);
          npcA.rotation.y = 0.3;
          npcA.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
          this.scene.add(npcA);
        } catch (e) { console.warn('[yl-npcA]', e); }

        this.ctx.interactor.add({
          id: 'yl-b', kind: 'generic',
          position: new THREE.Vector3(b2x, 0.9, b2z + 8.5),
          radius: 4.5, needsFacing: false,
          label: () => 'E 听讲解 · 东山洋楼 B',
          onActivate: () => {
            const L = StationWorld.YL_LINES.B;
            const i = ((this as any).ylLineB ?? -1) + 1;
            (this as any).ylLineB = i;
            const n = this.markYlSeen('B');
            this.ctx.ui.toast(L[i % L.length], 'ok', 5200);
            this.ctx.ui.toast('已参观洋楼 ' + n + '/2', 'info', 2400);
          },
        });

        // 讲解 NPC（人形）：B 楼门前
        try {
          const npcB = new Character(outfitFor('tourist', 977), 7);
          npcB.position.set(b2x + 2.8, 0.18, b2z + 9.6);
          npcB.rotation.y = -0.3;
          npcB.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
          this.scene.add(npcB);
        } catch (e) { console.warn('[yl-npcB]', e); }
        // 外壳碰撞（前墙留门洞）
        const hwB = 9.0 * s1, hdB = 5.5 * s1;
        this.collision.addSegment(b2x - hwB, b2z - hdB, b2x - 1.35 * s1, b2z - hdB);
        this.collision.addSegment(b2x + 1.35 * s1, b2z - hdB, b2x + hwB, b2z - hdB);
        this.collision.addSegment(b2x - hwB, b2z - hdB, b2x - hwB, b2z + hdB);
        this.collision.addSegment(b2x + hwB, b2z - hdB, b2x + hwB, b2z + hdB);
        this.collision.addSegment(b2x - hwB, b2z + hdB, b2x + hwB, b2z + hdB);   // 后墙整段
        this.collision.addSegment(b2x + 4.7 * s1, b2z + 3.55 * s1, b2x + 7.0 * s1, b2z + 3.55 * s1);
      } catch (e) { console.warn('[yanglouB]', e); }

      // 老地标的蓝玻璃压透明（它挡住新楼门洞视线）
      this.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.name.includes('glass')) return;
        for (const raw of (Array.isArray(m.material) ? m.material : [m.material])) {
          const mat = raw as THREE.MeshStandardMaterial;
          if (!mat || !mat.color || mat.color.b <= mat.color.r + 0.05) continue;
          mat.transparent = true;
          mat.opacity = 0.32;
          mat.depthWrite = false;
          mat.needsUpdate = true;
        }
      });
    }
    // 地标通道：按 landmarkAt 的实际方位铺人行道（六站通用）
    if (this.landmarkAt) {
      const walkM = new THREE.MeshStandardMaterial({ color: 0xbfbab1, roughness: 0.93 });
      const curbM = new THREE.MeshStandardMaterial({ color: 0x8d8880, roughness: 0.9 });
      const ax0 = this.origin.x, az0 = this.origin.z;
      const dx2 = this.landmarkAt.x - ax0, dz2 = this.landmarkAt.z - az0;
      const len = Math.hypot(dx2, dz2);
      if (len > 12) {
        const ang = Math.atan2(dz2, dx2);
        const path = new THREE.Mesh(new THREE.BoxGeometry(len + 10, 0.16, 15), walkM);
        path.position.set(ax0 + dx2 / 2, 0.10, az0 + dz2 / 2);
        path.rotation.y = -ang;
        path.receiveShadow = true;
        this.scene.add(path);
        for (const sgn of [-1, 1]) {
          const curb = new THREE.Mesh(new THREE.BoxGeometry(len + 10, 0.3, 0.5), curbM);
          curb.position.set(ax0 + dx2 / 2 + Math.cos(ang + Math.PI / 2) * sgn * 7.7, 0.16, az0 + dz2 / 2 + Math.sin(ang + Math.PI / 2) * sgn * 7.7);
          curb.rotation.y = -ang;
          this.scene.add(curb);
        }
        console.warn('[station] 地标通道朝向', Math.round((ang * 180) / Math.PI) + '°', '长度', Math.round(len));
      }
    }
    this.placeLandmarkGuide();   // 必须在 landmarkAt 赋值之后
    // 程序化方块合批：材质去重 → 按材质合并几何
    if (this.staticRoot) {
      try {
        const reused = dedupeMaterials(this.staticRoot);
        const { merged, removed } = bakeStatic(this.staticRoot, () => false);
        this.staticRoot.add(merged);
        console.warn('[station] 方块合批: 复用材质', reused, '合并网格', removed, '→', merged.children.length, '个绘制');
      } catch (e) { console.warn('[station] 合批失败', e); }
    }
    // 静态资源去重：把参数相同的材质合成一个实例（合批的前置条件）
    try {
      const reused = dedupeMaterials(this.scene);
      console.warn('[station] 材质去重复用:', reused);
    } catch (e) { console.warn('[station] 材质去重失败', e); }

    if (this.station === 'TYXL') {
        // 天环广场（街区东侧扩建区）
        try {
          const gt = await this.ctx.assets.gltf('/models/tianhe_plaza.glb');
          const th = gt.scene.clone(true);
          const TX = lx + 40, TZ = ez - front - 250;
          th.scale.set(1, 1.35, 1);   // 竖向拉伸：三层商场总高约 24m
          th.position.set(TX, 0.18, TZ);
          th.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
          this.scene.add(th);
          // 清掉天环占地范围内的原有城市建筑（避免遮挡广场）
          {
            const cx0 = TX, cz0 = TZ, R = 135;
            const hidden: THREE.Mesh[] = [];
            this.scene.traverse((o) => {
              const m = o as THREE.Mesh;
              if (!m.isMesh) return;
              let q: THREE.Object3D | null = o, inTh = false;
              while (q) { if (q === th) { inTh = true; break; } q = q.parent; }
              if (inTh) return;
              m.geometry.computeBoundingBox();
              const bb = m.geometry.boundingBox;
              if (!bb) return;
              const c = bb.clone().applyMatrix4(m.matrixWorld).getCenter(new THREE.Vector3());
              if (Math.hypot(c.x - cx0, c.z - cz0) < R && (bb.max.y - bb.min.y) > 4) {
                m.visible = false; hidden.push(m);
              }
            });
            console.warn('[tianhe] 清除遮挡建筑:', hidden.length);
          }
          // 隐藏程序化生成的旧天环地标（只保留导入的 GLB）
          this.scene.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            let q: THREE.Object3D | null = o, inTh = false;
            while (q) { if (q === th) { inTh = true; break; } q = q.parent; }
            if (inTh) return;
            const mn = (m.material as any)?.name ?? '';
            if (/tianhuan|dome/i.test(o.name) || /tianhuan|dome/i.test(mn)) m.visible = false;
          });
          const PODS = [[-38,6,10,7.5,28],[-20,24,8.5,6.5,-38],[6,27,7.5,6,-8],[28,12,7.5,5.5,52],[20,-16,6.5,5,18],[-14,-22,8,6,-24]];
          (this as any).tianhe = {
            x: TX, z: TZ,
            pods: PODS.flatMap(([cx, cy, rx, ry, deg]) => {
              const a = deg * Math.PI / 180;
              return [{ cx, cy, rx, ry, a }, { cx: -cx, cy, rx, ry, a: Math.PI - a }];
            }),
            esc: [0, 2, 4].flatMap((i, idx) => {
              const [cx, cy, , , deg] = PODS[i];
              const z0 = idx === 1 ? 4.4 : 0.0, z1 = idx === 1 ? 8.8 : 4.4;
              const a = deg * Math.PI / 180;
              return [{ cx, cy, a, z0, z1 }, { cx: -cx, cy, a: Math.PI - a, z0, z1 }];
            }),
          };
          // 碰撞：按导出的盒子中线加段
          const cj = await fetch('/models/tianhe_colliders.json').then(r => r.json()).catch(() => null);
          if (cj?.colliders) {
            for (const c of cj.colliders) {
              const cx = TX + (c.x0 + c.x1) / 2, cz = TZ + (c.z0 + c.z1) / 2;
              const wx = c.x1 - c.x0, wz = c.z1 - c.z0;
              if (wx >= wz) this.collision.addSegment(TX + c.x0, cz, TX + c.x1, cz);
              else this.collision.addSegment(cx, TZ + c.z0, cx, TZ + c.z1);
            }
          }
          // 注：天环东移后不再遮蔽体育西路景点建筑

          // 街区东延：把东山街景与天环之间的地面补齐
          const midX = (lx + TX) / 2;
          const spanW = Math.abs(TX - lx) + 160;
        // 地面铺装：画布生成石板贴图（分缝 + 每块色差），避免大片纯白
        const paveCv = document.createElement('canvas');
        paveCv.width = paveCv.height = 512;
        {
          const c = paveCv.getContext('2d')!;
          c.fillStyle = '#9d988f'; c.fillRect(0, 0, 512, 512);
          const N = 8, cell = 512 / N;
          for (let iy = 0; iy < N; iy++) {
            for (let ix = 0; ix < N; ix++) {
              const v = 146 + Math.floor(Math.random() * 34);
              c.fillStyle = `rgb(${v},${v - 4},${v - 10})`;
              c.fillRect(ix * cell + 2, iy * cell + 2, cell - 4, cell - 4);
            }
          }
          c.strokeStyle = 'rgba(64,60,55,0.8)'; c.lineWidth = 4;
          for (let i = 0; i <= N; i++) {
            c.beginPath(); c.moveTo(i * cell, 0); c.lineTo(i * cell, 512); c.stroke();
            c.beginPath(); c.moveTo(0, i * cell); c.lineTo(512, i * cell); c.stroke();
          }
        }
        const paveTex = new THREE.CanvasTexture(paveCv);
        paveTex.wrapS = paveTex.wrapT = THREE.RepeatWrapping;
        paveTex.repeat.set(Math.max(20, spanW / 3.2), 92);
        paveTex.colorSpace = THREE.SRGBColorSpace;
        paveTex.anisotropy = 4;
        const apron = new THREE.Mesh(
          new THREE.BoxGeometry(spanW, 0.36, 300),
          new THREE.MeshStandardMaterial({ map: paveTex, color: 0xa8a39a, roughness: 0.92, metalness: 0 }),
        );
        apron.position.set(midX, 0.0, TZ);   // 盒体：顶面 0.18，与街面齐平，有厚度不悬空
        apron.receiveShadow = true;
        this.scene.add(apron);
          // 连接通道（深一档的石材带）
          const road = new THREE.Mesh(
            new THREE.PlaneGeometry(Math.abs(TX - lx) - 40, 26),
            new THREE.MeshStandardMaterial({ color: 0x9a958a, roughness: 0.92 }),
          );
          road.rotation.x = -Math.PI / 2;
          road.position.set(midX, 0.05, TZ);
          road.receiveShadow = true;
          this.scene.add(road);
          // 店内店员 NPC（clerk）：按舱位布置，每人负责一个店面
        try {
          const PODSR: number[][] = [
            [-38, 6, 10, 7.5, 28], [-20, 24, 8.5, 6.5, -38], [6, 27, 7.5, 6, -8],
            [28, 12, 7.5, 5.5, 52], [20, -16, 6.5, 5, 18], [-14, -22, 8, 6, -24],
          ];
          const LVL = [0.18, 4.4, 8.8];
          let nClerk = 0;
          for (const pod of PODSR) {
            const cx = pod[0], cy = pod[1], rx = pod[2], ry = pod[3], a = (pod[4] * Math.PI) / 180;
            for (const flip of [false, true]) {
              for (let lvl = 0; lvl < 2; lvl++) {   // 3F 是露台，不布置店员
                for (let k = 0; k < 3; k++) {
                  const th = (2 * Math.PI * k) / 3 + 0.6;
                  const lx = Math.cos(th) * rx * 0.88, ly = Math.sin(th) * ry * 0.88;   // 贴近店面，避免站到中庭洞口
                  const bx = (flip ? -cx : cx) + lx * Math.cos(a) - ly * Math.sin(a);
                  const bz = cy + lx * Math.sin(a) + ly * Math.cos(a);
                  const wx = flip ? 95 - bx : bx;
                  const npc = new Character(outfitFor('clerk', 1200 + nClerk), 7);
                  npc.position.set(TX + wx, LVL[lvl] * 1.35, TZ + bz);
                  npc.rotation.y = Math.atan2(Math.cos(th + a), Math.sin(th + a));
                  npc.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = true; });
                  this.scene.add(npc);
                  nClerk++;
                }
              }
            }
          }
          console.warn('[tianhe] 店员 NPC:', nClerk);
        } catch (e) { console.warn('[tianhe-npc]', e); }

        // 清理：悬空的屋顶绿化圆盘 + 旧程序化天环穹顶
        {
          let nG = 0;
          th.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            const nm = (m.material as any)?.name ?? '';
            if (/leaf|green|planter/i.test(nm) && (m as any).position) {
              const wp = new THREE.Vector3(); m.getWorldPosition(wp);
              if (wp.y > 11.5) { m.visible = false; nG++; }
            }
          });
          if (lm) lm.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh && /tianhuan|dome|shell/i.test(m.name ?? '')) m.visible = false;
          });
          console.warn('[tianhe] 隐藏悬空绿化:', nG);
        }
        // 玻璃改半透明：让里面的三层楼板透出来（否则从街面看只有一层）
        {
          let nGlass = 0;
          th.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            for (const raw of mats) {
              const mm = raw as THREE.MeshStandardMaterial;
              if (!mm || !/glass/i.test(mm.name ?? '')) continue;
              mm.transparent = true;
              mm.opacity = 0.42;
              mm.depthWrite = false;
              mm.metalness = 0.1;
              mm.roughness = 0.08;
              mm.needsUpdate = true;
              nGlass++;
            }
          });
          console.warn('[tianhe] 玻璃半透明化:', nGlass);
        }
        // 广场家具：长椅 / 垃圾桶 / 灯柱（沿广场外圈布置）
        {
          const woodM = new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.8 });
          const darkM = new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 0.6, metalness: 0.3 });
          const poleM = new THREE.MeshStandardMaterial({ color: 0x6d6f73, roughness: 0.45, metalness: 0.5 });
          const glowM = new THREE.MeshStandardMaterial({ color: 0xfff3d6, emissive: 0xffe9bd, emissiveIntensity: 1.6, roughness: 0.5 });
          let nF = 0;
          for (let i = 0; i < 18; i++) {
            const a = (i / 18) * Math.PI * 2 + 0.22;
            const r = 66 + (i % 2) * 3;
            const fx = TX + Math.cos(a) * r, fz = TZ + Math.sin(a) * r;
            if (i % 3 === 0) {
              // 长椅：座板 + 两端腿
              const seat = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.16, 0.72), woodM);
              seat.position.set(fx, 0.18 + 0.46, fz);
              seat.rotation.y = -a;
              seat.castShadow = true; seat.receiveShadow = true;
              this.scene.add(seat);
              for (const sgn of [-1, 1]) {
                const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.46, 0.62), darkM);
                leg.position.set(fx + Math.cos(-a + Math.PI / 2) * sgn * 1.2, 0.18 + 0.23, fz + Math.sin(-a + Math.PI / 2) * sgn * 1.2);
                leg.rotation.y = -a;
                this.scene.add(leg);
              }
            } else if (i % 3 === 1) {
              // 垃圾桶
              const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.95, 12), darkM);
              bin.position.set(fx, 0.18 + 0.48, fz);
              bin.castShadow = true;
              this.scene.add(bin);
            } else {
              // 灯柱：杆 + 发光头
              const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 5.4, 10), poleM);
              pole.position.set(fx, 0.18 + 2.7, fz);
              pole.castShadow = true;
              this.scene.add(pole);
              const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), glowM);
              head.position.set(fx, 0.18 + 5.5, fz);
              this.scene.add(head);
              const lp = new THREE.PointLight(0xffe9bd, 26, 22, 1.6);
              lp.position.set(fx, 0.18 + 5.2, fz);
              this.scene.add(lp);
            }
            nF++;
          }
          console.warn('[tianhe] 广场家具:', nF);
        }

        // 补种树木：多层树冠 + 渐细树干，沿广场外圈与连接通道两侧密植
        {
          const trunkM = new THREE.MeshStandardMaterial({ color: 0x6b5136, roughness: 0.9 });
          const leafM = [
            new THREE.MeshStandardMaterial({ color: 0x3c6a38, roughness: 0.85, flatShading: true }),
            new THREE.MeshStandardMaterial({ color: 0x4d7b41, roughness: 0.85, flatShading: true }),
            new THREE.MeshStandardMaterial({ color: 0x5d8a4b, roughness: 0.85, flatShading: true }),
          ];
          let nT = 0;
          const plant = (x: number, z: number, sc: number) => {
            // 避开地铁口台面（13×8.6m）与建筑本体
            if (Math.hypot(x - TX, z - (TZ + 82)) < 16) return;
            if (Math.hypot(x - TX, z - TZ) < 62) return;
            const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.15 * sc, 0.26 * sc, 3.0 * sc, 7), trunkM);
            tr.position.set(x, 0.18 + 1.5 * sc, z);
            tr.castShadow = true;
            this.scene.add(tr);
            for (let k = 0; k < 3; k++) {
              const r = (1.9 - k * 0.42) * sc;
              const lf = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leafM[(nT + k) % 3]);
              lf.position.set(
                x + Math.cos((nT + k) * 2.1) * 0.3 * sc,
                0.18 + (2.9 + k * 1.0) * sc,
                z + Math.sin((nT + k) * 2.1) * 0.3 * sc,
              );
              lf.castShadow = true;
              this.scene.add(lf);
            }
            nT++;
          };
          // 外圈两排
          for (let i = 0; i < 26; i++) {
            const a = (i / 26) * Math.PI * 2 + 0.12;
            const r = 76 + (i % 2) * 7;
            plant(TX + Math.cos(a) * r, TZ + Math.sin(a) * r, 0.9 + ((i * 13) % 25) / 100);
          }
          // 连接通道两侧
          for (let i = 0; i < 10; i++) {
            const zz = TZ + 90 + i * 13;
            plant(TX - 16, zz, 0.95);
            plant(TX + 16, zz, 0.95);
          }
          console.warn('[tianhe] 补种树木:', nT);
        }
        // 出站指引：从地铁口到天环的发光箭头（沿路径等距摆放，朝向地标）
        {
          const arrowM = new THREE.MeshStandardMaterial({
            color: 0xffd166, emissive: 0xffb703, emissiveIntensity: 1.4, roughness: 0.5,
          });
          const from = new THREE.Vector3(TX, 0.2, TZ + 76);
          const to = new THREE.Vector3(TX, 0.2, TZ + 20);
          const N = 14;
          for (let i = 1; i <= N; i++) {
            const k = i / (N + 1);
            const px = from.x + (to.x - from.x) * k;
            const pz = from.z + (to.z - from.z) * k;
            const shape = new THREE.Shape();
            shape.moveTo(0, 1.6); shape.lineTo(-1.1, 0); shape.lineTo(-0.45, 0);
            shape.lineTo(-0.45, -1.4); shape.lineTo(0.45, -1.4); shape.lineTo(0.45, 0);
            shape.lineTo(1.1, 0); shape.closePath();
            const geo = new THREE.ShapeGeometry(shape);
            const m = new THREE.Mesh(geo, arrowM);
            m.rotation.x = -Math.PI / 2;
            m.rotation.z = Math.PI;                    // 指向 −Z（朝天环）
            m.position.set(px, 0.22, pz);
            this.scene.add(m);
          }
          // 地标方向立牌
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 3.0, 8),
            new THREE.MeshStandardMaterial({ color: 0x6d6f73, metalness: 0.5, roughness: 0.4 }));
          post.position.set(TX + 6, 1.5, TZ + 84);
          this.scene.add(post);
          const boardA = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.8, 0.10),
            new THREE.MeshStandardMaterial({ color: 0x1c6b3a, roughness: 0.6 }));
          boardA.position.set(TX + 6, 3.0, TZ + 84);
          this.scene.add(boardA);
          console.warn('[tianhe] 出站指引箭头:', N);
        }

        // 中庭吊灯：三层通高的环形吊灯（每个中庭一组）
        {
          const goldM = new THREE.MeshStandardMaterial({ color: 0xc9a25a, roughness: 0.35, metalness: 0.85 });
          const glowM = new THREE.MeshStandardMaterial({
            color: 0xfff2cf, emissive: 0xffe6b0, emissiveIntensity: 2.2, roughness: 0.4,
          });
          const glassRing = new THREE.MeshStandardMaterial({
            color: 0xdfe9f0, transparent: true, opacity: 0.35, roughness: 0.1, metalness: 0.2,
          });
          let nLamp = 0;
          for (const offX of [0, 95]) {
            const cxL = TX + offX, czL = TZ + 4;
            // 两道主环
            for (const [r, y, t] of [[9.2, 13.6, 0.34], [6.4, 15.4, 0.26]] as [number, number, number][]) {
              const ring = new THREE.Mesh(new THREE.TorusGeometry(r, t, 10, 72), goldM);
              ring.rotation.x = Math.PI / 2;
              ring.position.set(cxL, y, czL);
              ring.castShadow = true;
              this.scene.add(ring);
              // 环底发光条
              const glow = new THREE.Mesh(new THREE.TorusGeometry(r, t * 0.55, 8, 72), glowM);
              glow.rotation.x = Math.PI / 2;
              glow.position.set(cxL, y - t * 1.1, czL);
              this.scene.add(glow);
            }
            // 悬挂索
            for (let i = 0; i < 8; i++) {
              const a = (i / 8) * Math.PI * 2;
              const cableLen = 4.2;
              const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, cableLen, 6), goldM);
              cable.position.set(cxL + Math.cos(a) * 9.2, 15.4 + cableLen / 2, czL + Math.sin(a) * 9.2);
              this.scene.add(cable);
            }
            // 垂坠水晶（内外两圈）
            for (let i = 0; i < 40; i++) {
              const a = (i / 40) * Math.PI * 2;
              const rr = i % 2 === 0 ? 9.2 : 6.4;
              const yy = i % 2 === 0 ? 13.6 : 15.4;
              const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.02, 0.9, 5), glassRing);
              drop.position.set(cxL + Math.cos(a) * rr, yy - 0.55, czL + Math.sin(a) * rr);
              this.scene.add(drop);
            }
            // 灯光
            const l1 = new THREE.PointLight(0xffe6b8, 220, 46, 1.4);
            l1.position.set(cxL, 13.2, czL);
            this.scene.add(l1);
            const l2 = new THREE.PointLight(0xfff2cf, 120, 30, 1.6);
            l2.position.set(cxL, 15.0, czL);
            this.scene.add(l2);
            nLamp++;
          }
          console.warn('[tianhe] 中庭吊灯:', nLamp);
        }
        // 广场水景：外圈环形水池 + 中央涌泉
        {
          const waterM = new THREE.MeshStandardMaterial({
            color: 0x2f5d70, roughness: 0.05, metalness: 0.35,
            transparent: true, opacity: 0.88,
          });
          const rimM = new THREE.MeshStandardMaterial({ color: 0x8f8b84, roughness: 0.9 });
          const wx = TX + 0, wz = TZ + 46;
          const basin = new THREE.Mesh(new THREE.CylinderGeometry(11.0, 11.0, 0.5, 48), rimM);
          basin.position.set(wx, 0.18 + 0.05, wz);
          basin.receiveShadow = true;
          this.scene.add(basin);
          const water = new THREE.Mesh(new THREE.CylinderGeometry(10.4, 10.4, 0.12, 48), waterM);
          water.position.set(wx, 0.18 + 0.30, wz);
          this.scene.add(water);
          // 中央三层叠水
          for (let i = 0; i < 3; i++) {
            const r = 3.6 - i * 1.0;
            const d = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.9, 0.22, 36), rimM);
            d.position.set(wx, 0.18 + 0.42 + i * 0.45, wz);
            this.scene.add(d);
          }
          const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.30, 2.4, 12), waterM);
          jet.position.set(wx, 0.18 + 2.2, wz);
          this.scene.add(jet);
          console.warn('[tianhe] 水景完成');
        }
        // 建筑标识：壳体边缘一圈发光带（商场 logo 带）
        {
          const signM = new THREE.MeshStandardMaterial({
            color: 0xf5f0e2, emissive: 0xffe6b8, emissiveIntensity: 0.9, roughness: 0.6,
          });
          for (const dx2 of [-38, 95 - (-38)]) {
            const band = new THREE.Mesh(new THREE.TorusGeometry(11.6, 0.22, 8, 64), signM);
            band.rotation.x = Math.PI / 2;
            band.position.set(TX + dx2, 13.2, TZ + 6);
            this.scene.add(band);
          }
          console.warn('[tianhe] 标识带完成');
        }

        // 天环四周补一圈城市建筑（避开广场半径 100m 与地铁口）
        {
          const mat = new THREE.MeshStandardMaterial({ color: 0x8d8a92, roughness: 0.85 });
          let placed = 0;
          for (let i = 0; i < 26; i++) {
            const a = (i / 26) * Math.PI * 2 + 0.15;
            const rad = 130 + ((i * 37) % 70);
            const bx2 = TX + Math.cos(a) * rad, bz2 = TZ + Math.sin(a) * rad;
            if (Math.hypot(bz2 - (TZ + 82), bx2 - TX) < 26) continue;
            const w = 16 + (i % 4) * 6, h = 26 + ((i * 53) % 46), d = 16 + (i % 3) * 7;
            const bld = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
            bld.position.set(bx2, 0.18 + h / 2, bz2);
            bld.castShadow = true; bld.receiveShadow = true;
            this.scene.add(bld);
            placed++;
          }
          console.warn('[tianhe] 周边建筑:', placed);
        }

        // 补充照明
          for (const [dx2, dz2] of [[0, 0], [-38, 6], [38, 6]]) {
            const lamp = new THREE.PointLight(0xfff2dc, 160, 60, 1.2);
            lamp.position.set(TX + dx2, 12, TZ + dz2);
            this.scene.add(lamp);
          }
        } catch (e) { console.warn('[tianhe]', e); }

    }

    // 讲解员要站在地标前
    }
    // 六个可出站站统一摆一座 D 口地铁亭（样式一致，站名按站取），
    // 站在街面就能认出"从哪下站"，进站口同时是回站交互点
    {
      // 出入口是"大跨度雨棚 + 井口"的开放形态：13×8m 覆盖区 + 2m 铺装外扩。
      // XMK 寺院占满北侧街面，入口放寺东侧街对面空地（整座凹进街区，不压车道）；
      // 其余五站仍贴各自街口的人行道。
      // XMK：寺院占满北侧街面，入口放寺东侧街对面的空地（已验证可见）；
      // 其余五站仍在各自街口，等逐站找到"空旷且不遮挡"的点位再统一
      const south = this.station === 'XMK' || this.station === 'LSLY';
      const f = south ? -1 : 1;
      let kx = ex + (this.station === 'LSLY' ? 136 : south ? 98 : 20.5);
      let kz = south ? ez + front + 2.1 : ez - front - 3.2;
      // 体育西路：地铁口挪到天环广场外 80m 的空地上，不挤在建筑之间
      {
        const thp = (this as any).tianhe as { x: number; z: number } | undefined;
        if (this.station === 'TYXL' && thp) { kx = thp.x; kz = thp.z + 82; }
      }
      const kiosk = buildMetroEntrance(this.shortName, this.stationName.en);
      kiosk.position.set(kx, 0.18, kz);
      kiosk.rotation.y = south ? Math.PI : 0;
      this.scene.add(kiosk);
      // 铺装台面要能踩上去：heightAt 读的是 xmkPads，这里复用同一张表
      const padList = ((this as any).xmkPads as Array<{ x: number; z: number; hw: number; hd: number; y: number }> | undefined) ?? ((this as any).xmkPads = []);
      padList.push({ x: kx, z: kz, hw: 7.0, hd: 4.3, y: 0.26 });
      // 围挡：井口三面 + 柱列外侧，正面留出 7m 宽的入口
      const zn = kz - f * 4.0, zf = kz + f * 4.0;
      this.collision.addSegment(kx - 6.7, zn, kx + 6.7, zn);
      this.collision.addSegment(kx - 6.7, kz - 4.0, kx - 6.7, kz + 4.0);
      this.collision.addSegment(kx + 6.7, kz - 4.0, kx + 6.7, kz + 4.0);
      this.collision.addSegment(kx - 6.7, zf, kx - 3.6, zf);
      this.collision.addSegment(kx + 3.6, zf, kx + 6.7, zf);
      (this as any).xmkBackAt = new THREE.Vector3(kx, 0.18, kz + f * 4.7);
      // 背景楼脚下没有地面（城市地面只铺到街边），所以整排楼看起来悬空——先补一块场地
      this.box(96, 0.12, 44, kx + 4, 0.06, kz + 22, new THREE.MeshStandardMaterial({ color: 0xb6b1a6, roughness: 0.95 }), false).receiveShadow = true;
      // 出入口背后（南侧）原本是空地，补三栋街坊做背景；不投影、少层，控制 drawcall
      for (const [bx, bz, fl] of [[206, -24, 3], [230, -22.5, 4]]) {
        const bg = buildStationBlock({ ...pack, floors: fl, cols: 2 }, { map: this.streetMaps.facadeMap, rough: this.streetMaps.facadeRough });
        bg.position.set(bx, 0.12, bz);
        bg.rotation.y = Math.PI;             // 面朝北（朝出入口/街道）
        bg.name = 'GX_BgBlock';
        bg.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = false; });
        this.scene.add(bg);
      }
    }
    // 街西侧场地 + 实体街坊：原来那里只有天，镜头朝西是一大片空
    {
      const westGround = new THREE.MeshStandardMaterial({ color: 0xb6b1a6, roughness: 0.95 });
      this.box(150, 0.12, 40, ex - 46, 0.06, ez + 26, westGround, false).receiveShadow = true;
      const m1 = new THREE.MeshStandardMaterial({ color: 0xcac2b2, roughness: 0.9, map: this.streetMaps.facadeMap ?? null });
      const m2 = new THREE.MeshStandardMaterial({ color: 0xb2ab9c, roughness: 0.9, map: this.streetMaps.facadeMap ?? null });
      for (const [bx, h, m] of [[ex - 74, 15, m1], [ex - 58, 21, m2], [ex - 42, 13, m1]] as Array<[number, number, THREE.Material]>) {
        const b = this.box(14, h, 12, bx, h / 2 + 0.12, ez + 26, m, false);
        b.castShadow = false;
      }
    }
    // 街西侧远景：六站通用，带立面贴图的体块（3 个 drawcall）
    {
      const farMat = new THREE.MeshStandardMaterial({ color: 0xcfc7b8, roughness: 0.92, map: this.streetMaps.facadeMap ?? null });
      const farMat2 = new THREE.MeshStandardMaterial({ color: 0xb9b2a2, roughness: 0.92, map: this.streetMaps.facadeMap ?? null });
      for (const [bx, h, m] of [[ex - 66, 17, farMat], [ex - 50, 23, farMat2], [ex - 33, 14, farMat]] as Array<[number, number, THREE.Material]>) {
        const b = this.box(14, h, 12, bx, h / 2 + 0.18, ez - 27, m, false);
        b.castShadow = false;
      }
      for (const [bx, h, m] of [[ex - 64, 15, farMat2], [ex - 48, 20, farMat], [ex - 32, 12, farMat2]] as Array<[number, number, THREE.Material]>) {
        const b = this.box(14, h, 12, bx, h / 2 + 0.18, ez + 29, m, false);
        b.castShadow = false;
      }
    }
    // 站体搬走后留在街心的门架（远看像一块悬空白板）：按位置+颜色精确隐藏
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      const mat = m.material as THREE.MeshStandardMaterial | undefined;
      if (!m.isMesh || !mat || !mat.color) return;
      m.updateWorldMatrix(true, false);
      const p = new THREE.Vector3().setFromMatrixPosition(m.matrixWorld);
      const dx = p.x - this.origin.x, dz = Math.abs(p.z - this.origin.z);
      if (dx < 8 || dx > 20 || dz > 6 || p.y < 2) return;
      const hex = mat.color.getHexString();
      const isPortal = hex === 'b8ad99' || hex === 'd2c8b6' || (hex === 'ffffff' && m.geometry?.type === 'PlaneGeometry');
      if (isPortal) m.visible = false;
    });
    // 清掉站在街区空地里的闲人（x 在街道起点以西、y 在地面高度）：他们没有落脚点
    for (const p of [...this.people]) {
      if (p.position.y > -1 && p.position.x < this.origin.x - 1) {
        p.removeFromParent();
        const i = this.people.indexOf(p); if (i >= 0) this.people.splice(i, 1);
      }
    }
    this.landmarkSpec = spec;
    this.addStalls(ex, ez, front);
    const farStyle = this.station === 'TYXL' ? 'tower' : this.station === 'XL' ? 'industrial' : this.station === 'CJC' || this.station === 'DSK' ? 'old' : this.station === 'LSLY' ? 'setback' : 'mixed';
    const heightTier = this.station === 'TYXL' ? 'high' : this.station === 'CJC' || this.station === 'DSK' ? 'low' : 'mid';
    // distant instanced district disabled: its window bands read as floating black squares
    this.crossings = [ex + 14, ex + 78, ex + 146];
    this.crossings.forEach((cx, i) => {
      addCrosswalk(this.scene, cx, ez, rw);
      const sig = addTrafficLights(this.scene, cx, ez, rw); this.signals.push({ red: sig.red, green: sig.green, offset: i * 3.1 });
    });
    addManholes(this.scene, ex, ez);
    addLampPosts(this.scene, ex, ez, 8, rw / 2 + sw * 0.55, pf.lamp);
    const treePts: Array<[number, number]> = [];
    const lampXs = Array.from({ length: 8 }, (_, i) => ex + 6 + i * pf.lamp);
    for (let i = 0; i < 20; i++) for (const side of [-1, 1]) {
      const tx = ex + 10 + i * pf.tree; if (lampXs.some((lx) => Math.abs(lx - tx) < 6.0)) continue;
      treePts.push([tx, ez + side * (rw / 2 + sw * 0.68)]);
    }
    addStreetTrees(this.scene, treePts, 11 + this.station.length, pf.canopy);
    // 街道陈设（防撞柱/长椅/垃圾桶/公交站/盲道/路名牌），六站共用
    addStreetDressing(this.scene, ex, ez, rw, pf.walk);
    // 寺院一侧（z 变小的一侧）是殿前台基，停车会压在台阶上"悬空"，XMK 只停路南
    const carSpots: Array<[number, number, number]> = [[ex + 30, ez - (rw / 2 - 2.3), Math.PI / 2], [ex + 44, ez + (rw / 2 - 2.3), -Math.PI / 2], [ex + 64, ez - (rw / 2 - 2.3), Math.PI / 2], [ex + 82, ez + (rw / 2 - 2.3), -Math.PI / 2], [ex + 112, ez - (rw / 2 - 2.3), Math.PI / 2], [ex + 130, ez + (rw / 2 - 2.3), -Math.PI / 2], [ex + 154, ez - (rw / 2 - 2.3), Math.PI / 2], [ex + 172, ez + (rw / 2 - 2.3), -Math.PI / 2]];
    addParkedCars(this.scene, this.station === 'XMK' ? carSpots.filter((p) => p[1] > ez) : carSpots);
    this.traffic = addMovingCars(this.scene, ex, ez, rw, 11);
    for (let i = 0; i < 8; i++) {
      const side = i % 2 ? 1 : -1;
      const walkZ = ez + side * (rw / 2 + sw * 0.5);
      let pts: THREE.Vector3[]; let crossIdx = 0;
      if (i % 4 === 1) {
        // queue at the curb, cross at one of the zebra crossings, wait again
        const cx = this.crossings[0] ?? ex + 14; crossIdx = 0; const qx = i === 1 ? -0.8 : 0.8;
        pts = [new THREE.Vector3(cx + qx, 0.18, ez - side * (rw / 2 + sw * 0.3)), new THREE.Vector3(cx + qx, 0.18, ez - side * (rw / 2 + sw * 0.3)), new THREE.Vector3(cx + qx, 0.18, ez + side * (rw / 2 + sw * 0.3))];
      } else if (i % 4 === 2) {
        // walk up to a shopfront, pause, walk back
        pts = [new THREE.Vector3(ex + 34 + i * 6, 0.18, walkZ), new THREE.Vector3(ex + 34 + i * 6, 0.18, ez + side * (rw / 2 + sw + pf.setback - 0.6)), new THREE.Vector3(ex + 50 + i * 6, 0.18, walkZ)];
      } else {
        pts = [new THREE.Vector3(ex + 24 + i * 6, 0.18, walkZ), new THREE.Vector3(ex + 150 + i * 4, 0.18, walkZ)];
      }
      const c = new Character(outfitFor(i % 2 ? 'passenger' : 'tourist', 71 + i), 71 + i);
      c.position.copy(pts[0]); c.activity = 'walk'; c.speed = 0.95 + i * 0.08;
      this.scene.add(c); this.streetWalkers.push({ c, speed: c.speed, points: pts, idx: 1, wait: i % 4 === 1 ? 1.2 : 0, cross: i % 4 === 1, queue: pts[0].clone(), crossIdx });
    }
    // 出站导视牌已随站体迁移删除：原来立在路中央/人行道上没有依托，六站统一去掉
  }

  private applyGoldenSky() {
    const c = document.createElement('canvas'); c.width = 8; c.height = 256;
    const g = c.getContext('2d')!; const grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0.0, '#5f7fa6'); grd.addColorStop(0.38, '#b9a79c'); grd.addColorStop(0.68, '#efb37c'); grd.addColorStop(1.0, '#f9d9a8');
    g.fillStyle = grd; g.fillRect(0, 0, 8, 256);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; this.scene.background = tex;
    this.scene.fog = new THREE.Fog(0xe7b184, 55, 360);
    this.scene.environmentIntensity = 0.9;
  }

  private lightStreet(ex: number, ez: number) {
    // golden-hour low backlight from the far end of the street
    const key = new THREE.DirectionalLight(0xffb86e, 4.6);
    key.position.set(ex + 180, 18, ez - 30); key.target.position.set(ex + 10, 0, ez + 4); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); key.shadow.camera.left = -70; key.shadow.camera.right = 70; key.shadow.camera.top = 70; key.shadow.camera.bottom = -70; key.shadow.camera.far = 260;
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.04;
    this.scene.add(key, key.target);
    // 4-surface / 3-colour fill: sky blue, ground amber, cool rim, warm bounce
    const fill = new THREE.DirectionalLight(0x7fa9d9, 1.55); fill.position.set(ex - 20, 24, ez - 34); fill.target.position.set(ex + 10, 1, ez); this.scene.add(fill, fill.target);
    const rim = new THREE.DirectionalLight(0xffd39a, 2.2); rim.position.set(ex + 26, 9, ez + 32); rim.target.position.set(ex + 16, 1, ez); this.scene.add(rim, rim.target);
    const bounce = new THREE.DirectionalLight(0xd98f5f, 0.9); bounce.position.set(ex + 4, -2, ez + 20); bounce.target.position.set(ex + 10, 2, ez); this.scene.add(bounce, bounce.target);
    this.scene.add(new THREE.HemisphereLight(0xcfe2ff, 0x8a5d3b, 0.5));
    const exitFill = new THREE.PointLight(0xffd9a4, 5, 18, 1.6); exitFill.position.set(ex + 2, 3.4, ez); this.scene.add(exitFill);
    const sun = new THREE.Mesh(new THREE.SphereGeometry(12, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffd7a1, fog: false }));
    sun.position.set(ex + 380, 42, ez - 50); this.scene.add(sun);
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
      try { const tex = await this.ctx.assets.texture('/assets/textures/signage/' + file.replace('CJC', this.station) + '.png', { wrap: false, flipY: false }); for (const m of mats) { const prev = m.map; if (prev) { tex.offset.copy(prev.offset); tex.repeat.copy(prev.repeat); tex.wrapS = prev.wrapS; tex.wrapT = prev.wrapT; } m.map = tex; if (m.emissiveMap) m.emissiveMap = tex; m.needsUpdate = true; } } catch { }
    }));
  }

  private decorateCar(car: THREE.Group) {
    if (car.userData.decoratedSeats) return;
    car.userData.decoratedSeats = true;
    const seatMat = new THREE.MeshStandardMaterial({ color: 0xc9ccce, roughness: 0.3, metalness: 0.75 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(15, 0.16, 0.62), seatMat); seat.position.set(0, 0.5, -0.55); car.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(15, 0.72, 0.08), seatMat); back.position.set(0, 0.88, -0.8); back.rotation.x = -0.10; car.add(back);
    const under = new THREE.Mesh(new THREE.BoxGeometry(15, 0.36, 0.06), new THREE.MeshStandardMaterial({ color: 0x2b2d2f, roughness: 0.7 })); under.position.set(0, 0.22, -0.9); car.add(under);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(15, 0.06, 0.06), new THREE.MeshStandardMaterial({ color: 0xc96235, roughness: 0.6 })); stripe.position.set(0, 0.12, -0.96); car.add(stripe);
  }

  private boardNextName(dir: 1 | -1) {
    const arr = this.ctx.line.stations; const i = arr.findIndex((x) => x.key === this.station);
    const s = arr[i + dir]; return s?.name?.zh || s?.key || '终点站';
  }

  private drawBoard() {
    const c = this.boardCanvas; if (!c || !this.boardTex) return;
    const g = c.getContext('2d')!; g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = '#16212a'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#e0b93f'; g.fillRect(0, 0, 20, c.height);
    g.fillStyle = '#eef2ee'; g.font = '700 44px sans-serif'; g.fillText('1号线  ' + this.stationName.zh.replace('站',''), 50, 58);
    const next = this.boardNextName(1), prev = this.boardNextName(-1);
    if (this.trainState === 'atPlatform') {
      g.fillStyle = '#8fe3b0'; g.font = '700 54px sans-serif'; g.fillText('列车已到站 · 请选择车门上车', 50, 150);
      g.fillStyle = '#c7d3d0'; g.font = '30px sans-serif'; g.fillText('往 ' + next + ' / 往 ' + prev, 50, 220);
    } else if (this.trainState === 'arriving') {
      g.fillStyle = '#ffd479'; g.font = '700 54px sans-serif'; g.fillText('列车进站中 · 请站在黄线外', 50, 150);
      g.fillStyle = '#c7d3d0'; g.font = '30px sans-serif'; g.fillText('往 ' + next, 50, 220);
    } else {
      // 双向两行：上行/下行各自倒计时
      const c2s = Math.max(0, Math.ceil((this as any).trainCountdown2 ?? 90));
      const st2 = (this as any).trainState2 as string | undefined;
      g.fillStyle = '#ffd479'; g.font = '700 56px sans-serif';
      g.fillText('↑ 往 ' + next + '   ' + Math.max(0, Math.ceil(this.trainCountdown)) + ' 秒', 50, 140);
      g.fillStyle = st2 === 'atPlatform' ? '#8fe3b0' : '#9fd0c8'; g.font = '700 56px sans-serif';
      g.fillText('↓ 往 ' + prev + '   ' + (st2 === 'atPlatform' ? '列车已到站' : c2s + ' 秒'), 50, 215);
    }
    this.boardTex.needsUpdate = true;
    if (this.boardEl) {
      const sec = Math.max(0, Math.ceil(this.trainCountdown));
      this.boardEl.innerHTML = this.trainState === 'atPlatform' ? '<b style="color:#8fe3b0">列车已到站</b> · 请选择车门上车' : this.trainState === 'arriving' ? '<b style="color:#ffd479">列车进站中</b> · 请站在黄线外' : '<b style="color:#ffd479">↑' + next + '</b> ' + sec + ' 秒 &nbsp;·&nbsp; <b style="color:#9fd0c8">↓' + prev + '</b> ' + Math.max(0, Math.ceil((this as any).trainCountdown2 ?? 90)) + ' 秒';
    }
  }

  private boardTrain() {
    if (this.trainState !== 'atPlatform') { this.ctx.ui.toast('列车还未到站，请站在黄线外等候', 'info', 2200); return; }
    this.ctx.player.teleport(this.origin.x - 18, this.trainZ || (this.origin.z + 6.8), -Math.PI / 2, 0);
    this.ctx.player.position.y = this.deckY;
    if (this.carGroup) this.carGroup.visible = true;
    this.ctx.ui.toast('车门已开，走进任意一节车厢', 'ok', 2500);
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

  /** 烈士陵园站打卡地标：1:1 园林（320×440m），牌楼正对街道，园内可走、可打卡。 */
  private async buildLSLYPark(ex: number, ez: number, front: number, lx: number) {
    const glb = await this.ctx.assets.gltf('/models/lsly_park_core.glb');
    const park = glb.scene.clone(true);
    const bb0 = new THREE.Box3().setFromObject(park);
    const size0 = bb0.getSize(new THREE.Vector3());
    const s = 260 / Math.max(1, size0.x);
    park.scale.setScalar(s);
    const sb = new THREE.Box3().setFromObject(park);
    const pz = ez - front - 1.2 + 6 * s;
    park.position.set(lx, 0.18 - sb.min.y, pz);
    park.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = true; } });
    this.scene.add(park);

    // Blender (x,y) → 世界坐标
    const W = (x: number, y: number) => new THREE.Vector3(lx + x * s, 0.18, pz - y * s);

    // 地面：程序化砖缝贴图 + 法线（砖缝有凸起），主轴另用大块方砖
    const mkTex = (cv: HTMLCanvasElement, rx: number, ry: number) => {
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rx, ry);
      t.anisotropy = 8;
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    };
    const normalFromHeight = (h: HTMLCanvasElement) => {
      const hg = h.getContext('2d')!;
      const src = hg.getImageData(0, 0, 256, 256).data;
      const out = document.createElement('canvas'); out.width = out.height = 256;
      const og = out.getContext('2d')!;
      const img = og.createImageData(256, 256);
      const at = (x: number, y: number) => src[((((y + 256) % 256) * 256) + ((x + 256) % 256)) * 4] / 255;
      for (let y = 0; y < 256; y++) {
        for (let x = 0; x < 256; x++) {
          const dx = (at(x + 1, y) - at(x - 1, y)) * 2.2;
          const dy = (at(x, y + 1) - at(x, y - 1)) * 2.2;
          const len = Math.hypot(dx, dy, 1);
          const i = (y * 256 + x) * 4;
          img.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
          img.data[i + 1] = ((-dy / len) * 0.5 + 0.5) * 255;
          img.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
          img.data[i + 3] = 255;
        }
      }
      og.putImageData(img, 0, 0);
      const t = new THREE.CanvasTexture(out);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      t.needsUpdate = true;
      return t;
    };
    const makeTiles = (cells: number, base: string, groove: string, lineW: number) => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 256;
      const g = cv.getContext('2d')!;
      g.fillStyle = base; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 2600; i++) {
        const v = 190 + ((Math.random() * 46) | 0);
        g.fillStyle = 'rgba(' + v + ',' + (v - 2) + ',' + (v - 7) + ',0.3)';
        g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
      }
      const hc = document.createElement('canvas'); hc.width = hc.height = 256;
      const hg = hc.getContext('2d')!;
      hg.fillStyle = '#ffffff'; hg.fillRect(0, 0, 256, 256);
      const step = 256 / cells;
      g.strokeStyle = groove; g.lineWidth = lineW;
      hg.strokeStyle = '#2a2a2a'; hg.lineWidth = lineW + 2;
      for (let i = 0; i <= cells; i++) {
        const p = i * step;
        g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 256); g.stroke();
        g.beginPath(); g.moveTo(0, p); g.lineTo(256, p); g.stroke();
        hg.beginPath(); hg.moveTo(p, 0); hg.lineTo(p, 256); hg.stroke();
        hg.beginPath(); hg.moveTo(0, p); hg.lineTo(256, p); hg.stroke();
      }
      return { cv, hc };
    };
    const paveT = makeTiles(4, '#d6d3cc', 'rgba(96,92,86,0.75)', 6);
    const grassT = (() => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 256;
      const g = cv.getContext('2d')!;
      g.fillStyle = '#8a9c58'; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 4500; i++) {
        const r = 88 + ((Math.random() * 46) | 0), gr = 116 + ((Math.random() * 52) | 0), b = 58 + ((Math.random() * 36) | 0);
        g.fillStyle = 'rgba(' + r + ',' + gr + ',' + b + ',0.3)';
        g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
      }
      return cv;
    })();
    const paveMap = mkTex(paveT.cv, 60, 60);
    const paveNrm = normalFromHeight(paveT.hc); paveNrm.repeat.set(60, 60);
    const grassMap = mkTex(grassT, 90, 90);
    park.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      for (const raw of (Array.isArray(m.material) ? m.material : [m.material])) {
        const mat = raw as THREE.MeshStandardMaterial;
        if (!mat || mat.userData.__tuned) continue;
        mat.userData.__tuned = true;
        const n = (mat.name || '').toLowerCase();
        if (/innerwall|innerfloor|display/.test(n)) {
          // 内厅是封闭体积，室外光进不去：给内表面一点自发光当"环境光"
          mat.emissive = new THREE.Color(0x4a443a);
          mat.emissiveIntensity = 1.0;
        }
        if (/glow/.test(n)) { mat.emissiveIntensity = 2.2; }
        if (/pave|stone|concrete/.test(n)) {
          mat.map = paveMap; mat.normalMap = paveNrm; mat.normalScale = new THREE.Vector2(1.0, 1.0);
          if (mat.color) mat.color.multiplyScalar(0.98);
        } else if (/grass|leaf|bush|soil|flower/.test(n)) {
          mat.map = grassMap;
          if (mat.color) mat.color.multiplyScalar(1.0);
        }
        mat.roughness = Math.max(mat.roughness ?? 0.9, 0.93);
        // 内厅是布尔掏空后的内表面，单面渲染会被剔除 → 双面 + 提亮自发光
        mat.side = THREE.DoubleSide;
        if (mat.emissive && mat.emissive.getHex() !== 0) mat.emissiveIntensity = Math.max(mat.emissiveIntensity ?? 1, 1.4);
        mat.needsUpdate = true;
      }
    });

    // 内厅照明：只加两盏（纪念堂 / 圆楼），不触碰 16 盏点光预算
    for (const gy of [178, 200, 222]) {
      const lp = W(-96, gy);
      const lamp = new THREE.PointLight(0xfff2dc, 210, 42, 1.2);
      lamp.position.set(lp.x, 8.2, lp.z);
      lamp.castShadow = false; this.scene.add(lamp);
    }
    // 补一层半球光：内厅没有死黑角落（强度很低，不影响室外观感）
    const insideAmb = new THREE.HemisphereLight(0xd6e0ee, 0x4a4038, 0.28);
    this.scene.add(insideAmb);
    const rotLamp = new THREE.PointLight(0xfff2dc, 120, 34, 1.2);
    const rp = W(46, 288); rotLamp.position.set(rp.x, 6.8, rp.z);
    rotLamp.castShadow = false; this.scene.add(rotLamp);

    // 远景 LOD：每个合并体加一个盒体代理，320m 以外切代理（14 个物体 → 远景只画盒体）
    try {
      const kids: THREE.Mesh[] = [];
      park.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) kids.push(m); });
      for (const m of kids) {
        const parent = m.parent;
        if (!parent || !m.geometry) continue;
        m.geometry.computeBoundingBox();
        const bb = m.geometry.boundingBox!;
        const size = bb.getSize(new THREE.Vector3());
        const center = bb.getCenter(new THREE.Vector3());
        const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
        const proxyMat = mat.clone();
        proxyMat.map = null; proxyMat.normalMap = null;
        const proxy = new THREE.Mesh(new THREE.BoxGeometry(Math.max(size.x, 1), Math.max(size.y, 1), Math.max(size.z, 1)), proxyMat);
        proxy.position.copy(center);
        const lodObj = new THREE.LOD();
        parent.remove(m);
        lodObj.addLevel(m, 0);
        lodObj.addLevel(proxy, 320);
        lodObj.position.copy(m.position);
        parent.add(lodObj);
      }
    } catch { /* LOD 失败不影响主流程 */ }

    // 主轴：单独一张大块方砖（2×2 格 / 256px），铺在轴线正中
    const axisT = makeTiles(2, '#cfc9bd', 'rgba(88,83,76,0.8)', 8);
    const axisMap = mkTex(axisT.cv, 1.6, 46);
    const axisNrm = normalFromHeight(axisT.hc); axisNrm.repeat.set(1.6, 46);
    const axisGeo = new THREE.PlaneGeometry(6.4, 330);
    const axisMat = new THREE.MeshStandardMaterial({ map: axisMap, normalMap: axisNrm, roughness: 0.95, metalness: 0 });
    const axisMesh = new THREE.Mesh(axisGeo, axisMat);
    axisMesh.rotation.x = -Math.PI / 2;
    axisMesh.position.set(lx, 0.205, pz - 190 * s);
    axisMesh.receiveShadow = true;
    this.scene.add(axisMesh);

    // 污渍 / 落叶贴片：12 张，随机散布在主轴上
    const decalTex = (() => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128;
      const g = cv.getContext('2d')!;
      g.clearRect(0, 0, 128, 128);
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * Math.PI * 2, r = Math.random() * 44;
        const x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r;
        const rad = 4 + Math.random() * 12;
        const leaf = Math.random() < 0.45;
        g.fillStyle = leaf ? 'rgba(122,126,56,0.8)' : 'rgba(66,62,54,0.62)';
        g.beginPath(); g.ellipse(x, y, rad, rad * (leaf ? 0.55 : 1), Math.random() * 3, 0, Math.PI * 2); g.fill();
      }
      const t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    })();
    const decalMat = new THREE.MeshStandardMaterial({ map: decalTex, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    for (let i = 0; i < 12; i++) {
      const w = 3 + Math.random() * 3;
      const dg = new THREE.Mesh(new THREE.PlaneGeometry(w, w), decalMat);
      dg.rotation.x = -Math.PI / 2;
      dg.rotation.z = Math.random() * Math.PI * 2;
      const along = 20 + i * 26 + Math.random() * 10;
      dg.position.set(lx + (Math.random() - 0.5) * 9, 0.212, pz - along * s);
      this.scene.add(dg);
    }

    const footprint = new THREE.Box3().setFromObject(park);
    (this as any).lslyParkBox = footprint.clone();
    (this as any).lslyParkRoot = park;
    this.cleanLSLYOverlaps();

    // 碰撞：牌楼只挡柱子（三间可穿）、带门洞的建筑用"四边墙 + 门口缺口"
    const walled = (cx: number, cy: number, hw: number, hd: number, side: 'N' | 'S' | 'E' | 'W', gap: number) => {
      const x0 = cx - hw, x1 = cx + hw, y0 = cy - hd, y1 = cy + hd;
      const seg = (ax: number, ay: number, bx: number, by: number) => {
        const p = W(ax, ay), q = W(bx, by);
        this.collision.addSegment(p.x, p.z, q.x, q.z);
      };
      if (side === 'S') { seg(x0, y0, cx - gap, y0); seg(cx + gap, y0, x1, y0); } else seg(x0, y0, x1, y0);
      if (side === 'N') { seg(x0, y1, cx - gap, y1); seg(cx + gap, y1, x1, y1); } else seg(x0, y1, x1, y1);
      if (side === 'W') { seg(x0, y0, x0, cy - gap); seg(x0, cy + gap, x0, y1); } else seg(x0, y0, x0, y1);
      if (side === 'E') { seg(x1, y0, x1, cy - gap); seg(x1, cy + gap, x1, y1); } else seg(x1, y0, x1, y1);
    };
    // 牌楼四柱
    for (const px of [-9.4, -3.4, 3.4, 9.4]) {
      const p = W(px, 6);
      this.collision.addBox(p.x, p.z, 0.9 * s, 0.9 * s);
    }
    // 方尖碑基座、圆楼、碑廊、长廊、服务房、两座院落外的展厅
    for (const [cx, cy, hw, hd] of [
      [0, 360, 13, 13], [46, 288, 15.5, 15.5], [22, 104, 3.2, 47], [138, 158, 3.2, 31],
      [-142, 300, 6, 21], [-142, 120, 6, 18], [40, 408, 24, 6],
    ] as Array<[number, number, number, number]>) {
      const w = W(cx, cy);
      this.collision.addBox(w.x, w.z, hw * s, hd * s);
    }
    // 可进入的建筑：门洞留缺口（Blender 坐标：+X 东、-Y 南）
    walled(-96, 200, 12, 21, 'E', 3.2);     // 纪念堂（门朝东）
    walled(126, 382, 18, 15, 'S', 1.8);     // 院落 1
    walled(-105, 345, 18, 15, 'S', 1.8);    // 院落 2
    walled(122, 62, 13, 8, 'S', 2.0);       // 展厅 1
    walled(-124, 336, 13, 8, 'S', 2.0);     // 展厅 2
    walled(-21, 8, 4, 3.5, 'W', 1.4);       // 门房（西侧那栋，门朝东）
    walled(21, 8, 4, 3.5, 'E', 1.4);        // 门房（东侧那栋，门朝西）
    const a = W(-152, 0), b = W(-16, 0), c = W(16, 0), d = W(152, 0);
    const e = W(152, 420), f = W(-152, 420);
    this.collision.addSegment(a.x, a.z, b.x, b.z);
    this.collision.addSegment(c.x, c.z, d.x, d.z);
    this.collision.addSegment(a.x, a.z, f.x, f.z);
    this.collision.addSegment(d.x, d.z, e.x, e.z);
    this.collision.addSegment(f.x, f.z, e.x, e.z);
    const l1 = W(80, 168), l2 = W(100, 292);
    this.collision.addBox(l1.x, l1.z, 56 * s, 54 * s);
    this.collision.addBox(l2.x, l2.z, 40 * s, 35 * s);

    // 打卡点
    this.landmarkAt = W(0, 8);
    const add = (id: string, x: number, y: number, label: string) => this.ctx.interactor.add({
      id, kind: 'info', position: W(x, y), radius: 7.0, needsFacing: false,
      label: () => label, onActivate: () => this.ctx.ui.toast(label, 'ok', 3600),
    });
    add('lsly-gate', 0, 12, '烈士陵园 · 石牌楼');
    add('lsly-monument', 0, 330, '烈士纪念碑 · 46m');
    add('lsly-rotunda', 46, 288, '圆形纪念堂 · 环形柱廊');
    add('lsly-hall', -70, 200, '烈士陵园纪念堂');
    add('lsly-pavilion', 78, 152, '湖心亭 · 长堤');

    // 讲解员：站在纪念堂门口，按 E 逐段讲解园史
    const guidePos = W(-86, 200);
    const guide = new Character(outfitFor('tourist', 417), 7);
    guide.position.set(guidePos.x, 1.06, guidePos.z);
    guide.rotation.y = -Math.PI / 2;
    guide.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    this.scene.add(guide);
    (this as any).guideNpc = guide;
    const script = [
      '讲解员：1954 年，广州市政府为纪念 1927 年广州起义牺牲的烈士，在此兴建烈士陵园。',
      '讲解员：园正中 46m 的方尖碑是广州起义纪念碑，碑身逐层收分，取“枪杆子里面出政权”之意。',
      '讲解员：西侧纪念堂陈列烈士遗物；东侧圆形纪念堂以环形柱廊环抱草顶穹窿，寓意生生不息。',
      '讲解员：每年清明，市民沿着这条中轴线献花，从石牌楼一路走到碑前。',
    ];
    let line = 0;
    this.ctx.interactor.add({
      id: 'lsly-guide', kind: 'info', position: guidePos.clone().setY(1.06), radius: 4.5, needsFacing: false,
      label: () => '听讲解 · 烈士陵园园史',
      onActivate: () => {
        this.ctx.ui.toast(script[line % script.length], 'info', 6500);
        line += 1;
      },
    });

    this.ctx.ui.toast('烈士陵园 · 沿主轴直上可达纪念碑', 'ok', 4200);
  }

  /** 把落在陵园范围内的旧街景体块清掉（地标之后才生成的街区体块也能覆盖到）。 */
  private cleanLSLYOverlaps() {
    const park = (this as any).lslyParkRoot as THREE.Object3D | undefined;
    const box = (this as any).lslyParkBox as THREE.Box3 | undefined;
    if (!park || !box) return;
    const descendants = new Set<THREE.Object3D>();
    park.traverse((o) => descendants.add(o));
    const keep = /road|ground|pavement|sidewalk|kerb|grass|lawn|water|rail|track|lamp|tree|sky/i;
    const wp = new THREE.Vector3();
    const sz = new THREE.Vector3();
    const inPark = (x: number, z: number, pad = 8) =>
      x > box.min.x - pad && x < box.max.x + pad && z > box.min.z - pad && z < box.max.z + pad;
    const victims: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || descendants.has(m) || keep.test(m.name)) return;
      if ((m as THREE.InstancedMesh).isInstancedMesh) {
        const im = m as THREE.InstancedMesh;
        const mat4 = new THREE.Matrix4();
        let touched = false;
        for (let i = 0; i < im.count; i++) {
          im.getMatrixAt(i, mat4);
          wp.setFromMatrixPosition(mat4);
          if (inPark(wp.x, wp.z)) { mat4.scale(new THREE.Vector3(0, 0, 0)); im.setMatrixAt(i, mat4); touched = true; }
        }
        if (touched) im.instanceMatrix.needsUpdate = true;
        return;
      }
      m.getWorldPosition(wp);
      if (!inPark(wp.x, wp.z)) return;
      const b = new THREE.Box3().setFromObject(m);
      b.getSize(sz);
      // 只放过"又薄又大的地坪"，其余（含幕墙碎片、栏杆、招牌）一律清掉
      if (sz.y < 0.6 && (sz.x > 60 || sz.z > 60)) return;
      victims.push(m);
    });
    for (const v of victims) v.visible = false;
  }

  /** 地标通用材质调优：程序化地面贴图 + 双面（内表面）/法线，全部站共用。 */
  private tuneLandmarkMaterials(root: THREE.Object3D) {
    const mk = (kind: 'pave' | 'grass') => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 256;
      const g = cv.getContext('2d')!;
      if (kind === 'pave') {
        g.fillStyle = '#d6d3cc'; g.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 2600; i++) {
          const v = 190 + ((Math.random() * 46) | 0);
          g.fillStyle = 'rgba(' + v + ',' + (v - 2) + ',' + (v - 7) + ',0.3)';
          g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
        }
        g.strokeStyle = 'rgba(96,92,86,0.7)'; g.lineWidth = 6;
        for (let i = 0; i <= 4; i++) {
          const p = i * 64;
          g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 256); g.stroke();
          g.beginPath(); g.moveTo(0, p); g.lineTo(256, p); g.stroke();
        }
      } else {
        g.fillStyle = '#8a9c58'; g.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 4200; i++) {
          const r = 88 + ((Math.random() * 46) | 0), gr = 116 + ((Math.random() * 52) | 0), b = 58 + ((Math.random() * 36) | 0);
          g.fillStyle = 'rgba(' + r + ',' + gr + ',' + b + ',0.3)';
          g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
        }
      }
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(60, 60); t.anisotropy = 8;
      t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
      return t;
    };
    const pave = mk('pave'), grass = mk('grass');
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      for (const raw of (Array.isArray(m.material) ? m.material : [m.material])) {
        const mat = raw as THREE.MeshStandardMaterial;
        if (!mat || mat.userData.__tuned) continue;
        mat.userData.__tuned = true;
        const n = (mat.name || '').toLowerCase();
        if (/pave|stone|concrete|ground|floor/.test(n)) {
          mat.map = pave; if (mat.color) mat.color.multiplyScalar(0.98);
        } else if (/grass|lawn|leaf|foliage|tree/.test(n)) {
          mat.map = grass;
        }
        mat.side = THREE.DoubleSide;
        mat.roughness = Math.max(mat.roughness ?? 0.9, 0.9);
        mat.needsUpdate = true;
      }
    });
  }

  /** 记录已参观的洋楼（localStorage 持久化），返回已参观数量 */
  private markYlSeen(key: 'A' | 'B'): number {
    let set: Set<string>;
    try {
      const raw = localStorage.getItem('gzl1.yl.seen');
      set = new Set<string>(raw ? (JSON.parse(raw) as string[]) : []);
    } catch { set = new Set<string>(); }
    set.add(key);
    try { localStorage.setItem('gzl1.yl.seen', JSON.stringify([...set])); } catch { /* 无痕模式 */ }
    return set.size;
  }

  /** 东山洋楼 A/B 的讲解词（按 E 轮换） */
  static YL_LINES = {
    A: [
      '东山洋楼 A｜1920 年代华侨住宅：底层白灰泥粗石砌基座，上两层红砖墩柱廊，阳台铁艺栏杆出挑。',
      '柱廊用两根白色爱奥尼柱贯通二三层，凹廊退进 1.2 米，是为广州湿热气候遮阳通风的做法。',
      '三层均开放：一层门厅、二层展厅、三层眺望街景；楼梯在建筑后部。',
    ],
    B: [
      '东山洋楼 B｜红砖清水墙，两个半圆凸窗从地面直升到女儿墙，是这批住宅里最讲究的采光处理。',
      '入口上方的波浪形雨篷用曲线放样做出中间下凹、两端上翘，是 1930 年代装饰艺术影响的痕迹。',
      '一至三层可经两跑楼梯登临，二层可俯瞰整条街的红砖立面。',
    ],
  };

  /** 各地标的历史讲解词（讲解员 NPC 用） */
  private static readonly GUIDE_LINES: Record<string, string[]> = {
    CJC: [
      '讲解员：陈家祠建于清光绪二十年（1894），由广东七十二县陈姓宗族合建，是岭南宗祠建筑的集大成者。',
      '讲解员：整座建筑以“三进三路九堂两厢”布局，十九座单体建筑用青云巷相连，廊庑贯通。',
      '讲解员：屋脊上的灰塑与陶塑是最大看点，题材从三国演义到岭南花鸟，全长逾千米。',
      '讲解员：民间又叫它“陈氏书院”，清末这里曾为陈姓子弟赴考提供落脚与资助。',
    ],
    XMK: [
      '讲解员：光孝寺是岭南现存最古老的寺院之一，始建于东晋，有“岭南第一古刹”之称。',
      '讲解员：六祖慧能在此落发受戒，寺内瘗发塔即为纪念此事而建。',
      '讲解员：现存的东、西铁塔铸于南汉，是中国现存最早的大型铁铸佛塔。',
      '讲解员：寺院坐北朝南，中轴线上依次为山门、天王殿、大雄宝殿与瘗发塔。',
    ],
    DSK: [
      '讲解员：东山口一带是广州近代侨居建筑最集中的区域，红砖洋楼与麻石街巷交错。',
      '讲解员：清末民初，华侨与教会在此建宅办学，形成了独特的“东山洋楼”风貌。',
      '讲解员：楼群多为两三层砖木结构，前有庭院、后有花园，仿西式柱廊配岭南趟栊门。',
      '讲解员：沿新河浦一带至今保存数百栋历史建筑，是广州的近现代城市记忆。',
    ],
    TYXL: [
      '讲解员：天环广场（Parc Central）位于天河路商圈核心，2016 年开业，是广州新一代的商业地标。',
      '讲解员：它最醒目的是两片流线型玻璃穹顶，形似双鱼，覆盖着整条室内商业街。',
      '讲解员：中央是下沉式广场，与地面层的屋顶花园上下贯通，逛街时能一路看到天空。',
      '讲解员：体育西路站是 1 号线与 3 号线的换乘站，从这里出站即是天河路商圈。',
    ],
    LSLY: [
      '讲解员：1954 年，广州市政府为纪念 1927 年广州起义牺牲的烈士，在此兴建烈士陵园。',
      '讲解员：园正中 46m 的方尖碑是广州起义纪念碑，碑身逐层收分，取“枪杆子里面出政权”之意。',
      '讲解员：西侧纪念堂陈列烈士遗物；东侧圆形纪念堂以环形柱廊环抱草顶穹窿，寓意生生不息。',
      '讲解员：每年清明，市民沿着这条中轴线献花，从石牌楼一路走到碑前。',
    ],
    XL: [
      '讲解员：西塱一带曾是广州钢铁厂的厂区，高炉与铁轨是这座城市的工业记忆。',
      '讲解员：广钢 1958 年点火，2013 年停产搬迁，厂区如今转型为工业遗址公园。',
      '讲解员：保留的高炉、通廊与铁轨被改造成观景平台与步道。',
      '讲解员：西塱站是 1 号线与广佛线的换乘站，也是这段工业记忆的入口。',
    ],
  };

  /** 在地标前放一位讲解员，按 E 轮播本站历史。 */
  private placeLandmarkGuide() {
    const at = this.landmarkAt;
    if (!at) return;
    const lines = StationWorld.GUIDE_LINES[this.station] ?? [];
    if (!lines.length) return;
    const gx = at.x + 3.2, gz = at.z + 2.6;
    const npc = new Character(outfitFor('tourist', 900 + this.station.length * 37), 7);
    npc.position.set(gx, at.y, gz);
    npc.rotation.y = Math.PI * 0.75;
    npc.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    this.scene.add(npc);
    let line = 0;
    this.ctx.interactor.add({
      id: 'landmark-guide', kind: 'info',
      position: new THREE.Vector3(gx, at.y + 0.9, gz), radius: 4.5, needsFacing: false,
      label: () => '听讲解 · ' + (this.landmarkSpec?.name ?? '本站历史'),
      onActivate: () => {
        this.ctx.ui.toast(lines[line % lines.length], 'info', 6500);
        line += 1;
      },
    });
  }

  enter() {
    if (this.station === 'LSLY') this.cleanLSLYOverlaps();
    const { player, ui, engine, input, interactor } = this.ctx;
    if (this.landmarkAt && this.landmarkSpec) {
      interactor.add({ id: 'landmark', kind: 'info', position: this.landmarkAt, radius: 5.0, needsFacing: false, label: () => this.station === 'XL' ? '参观 · 广钢遗址（可直接走入厂区）' : `参观 · ${this.landmarkSpec!.name}`, onActivate: () => ui.toast(this.landmarkSpec!.name + ' · ' + this.landmarkSpec!.info, 'ok', 5200) });
    }
    const backAt = (this as any).xmkBackAt as THREE.Vector3 | undefined;
    if (backAt) {
      interactor.add({ id: 'metro-entrance', kind: 'info', position: backAt, radius: 5.0, needsFacing: false, label: () => `进站 · ${this.shortName}站`, onActivate: () => { player.teleport(this.origin.x + 26, this.origin.z, Math.PI / 2, 0); player.position.y = 0.46; ui.toast(`${this.shortName}站 · 已回到站厅`, 'ok', 2400); } });
    }
    this.guide = new Guide({ ui, scene: this.scene, player, input, arrows: { size: 0.6, step: 2.2, count: 18 } });
    this.guide.setGoals([]);
    this.arriveInCar = !!(this.stationParams as any).handoff;
    player.collision = this.collision; player.bounds = null; player.opts.eyeHeight = 1.6;
    this.prevWalk = player.opts.walkSpeed; this.prevRun = player.opts.runSpeed; this.prevEye = player.opts.eyeHeight;
    // 站厅↔地面垂直交通：把原来的裸露坡道改成带侧墙的楼梯间（可见台阶 + 扶手）
    try {
      const stairM = new THREE.MeshStandardMaterial({ color: 0xa8a49c, roughness: 0.93 });
      const wallM2 = new THREE.MeshStandardMaterial({ color: 0xcfcbc3, roughness: 0.9 });
      const railM2 = new THREE.MeshStandardMaterial({ color: 0x4a4d52, metalness: 0.6, roughness: 0.35 });
      const x0 = this.origin.x, x1 = this.origin.x + 11, z0 = this.origin.z - 4.2, z1 = this.origin.z + 4.2;
      const top = 0.18, bot = this.deckY;
      const steps = 14;
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps, t1 = (i + 1) / steps;
        const sx = x0 + (x1 - x0) * (t0 + t1) / 2;
        const y = top + (bot - top) * ((t0 + t1) / 2);
        const st = new THREE.Mesh(new THREE.BoxGeometry((x1 - x0) / steps + 0.02, Math.abs(top - bot) / steps + 0.04, z1 - z0), stairM);
        st.position.set(sx, y, (z0 + z1) / 2);
        st.receiveShadow = true; st.castShadow = true;
        this.scene.add(st);
      }
      // 两侧墙 + 扶手
      for (const zz of [z0 - 0.18, z1 + 0.18]) {
        const w = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 0.6, Math.abs(top - bot) + 0.9, 0.3), wallM2);
        w.position.set((x0 + x1) / 2, (top + bot) / 2 + 0.25, zz);
        this.scene.add(w);
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, x1 - x0, 8), railM2);
        rail.rotation.z = Math.PI / 2;
        rail.rotation.y = 0;
        rail.position.set((x0 + x1) / 2, (top + bot) / 2 + 1.05, zz);
        // 沿坡度倾斜
        rail.rotation.z = Math.PI / 2;
        const tilt = Math.atan2(top - bot, x1 - x0);
        rail.rotation.y = -tilt;
        this.scene.add(rail);
      }
      console.warn('[station] 站厅楼梯间已建');
    } catch (e) { console.warn('[station-stair]', e); }

    // 扶梯/楼梯末端补楼板：按它们的实际包围盒铺一块板，消除黑洞
    try {
      const slabM = new THREE.MeshStandardMaterial({ color: 0x9d9a94, roughness: 0.95, metalness: 0 });
      const box = new THREE.Box3(), size = new THREE.Vector3(), ctr = new THREE.Vector3();
      let nSlab = 0;
      this.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !/SM_Escalator|SM_Stair_Fixed|StairEscalator/i.test(m.name)) return;
        box.setFromObject(m); box.getSize(size); box.getCenter(ctr);
        if (size.x < 0.5 || size.z < 0.5) return;
        const slab = new THREE.Mesh(new THREE.BoxGeometry(size.x + 1.2, 0.34, size.z + 1.2), slabM);
        slab.position.set(ctr.x, this.deckY - 0.17, ctr.z);
        slab.receiveShadow = true;
        this.scene.add(slab);
        nSlab++;
      });
      console.warn('[station] 扶梯末端补板:', nSlab);
    } catch (e) { console.warn('[station-slab]', e); }

    player.opts.walkSpeed = 3.0; player.opts.runSpeed = 6.0; player.heightAt = (px, pz, py) => {
      const pads = (this as any).xmkPads as Array<{ x: number; z: number; hw: number; hd: number; y: number }> | undefined;
      if (pads) {
        const RAMP = 1.4, BASE = 0.18;
        let best = -1;
        for (const p of pads) {
          const dx = Math.max(0, Math.abs(px - p.x) - p.hw);
          const dz = Math.max(0, Math.abs(pz - p.z) - p.hd);
          const d = Math.sqrt(dx * dx + dz * dz);
          if (d >= RAMP) continue;
          const t = 1 - d / RAMP;
          const y = BASE + (p.y - BASE) * t;
          if (y > best) best = y;
        }
        if (best > 0) return best;
      }
      // 天环广场：舱体楼层 + 扶梯坡道
      {
        const th = (this as any).tianhe as
          | { x: number; z: number; pods: { cx: number; cy: number; rx: number; ry: number; a: number }[];
              esc: { cx: number; cy: number; a: number; z0: number; z1: number }[] }
          | undefined;
        if (th) {
          const lxp = px - th.x, lzp = pz - th.z;
          for (const p of th.pods) {
            const dx2 = lxp - p.cx, dz2 = lzp - p.cy;
            const ca = Math.cos(-p.a), sa = Math.sin(-p.a);
            const lx2 = dx2 * ca - dz2 * sa, lz2 = dx2 * sa + dz2 * ca;
            if ((lx2 / p.rx) ** 2 + (lz2 / p.ry) ** 2 <= 1.0) {
              for (const e of th.esc) {
                if (Math.abs(e.cx - p.cx) > 0.01 || Math.abs(e.cy - p.cy) > 0.01) continue;
                const ex = lxp - e.cx, ez2 = lzp - e.cy;
                const ea = Math.cos(-e.a), eb = Math.sin(-e.a);
                const exx = ex * ea - ez2 * eb, ezz = ex * eb + ez2 * ea;
                if (Math.abs(ezz) < 1.3 && Math.abs(exx) < 4.3) {
                  const t = Math.min(1, Math.max(0, (exx + 4.2) / 8.4));
                  return 0.18 + (e.z0 + (e.z1 - e.z0) * t) * 1.35;
                }
              }
              const cur = typeof py === 'number' ? py : 0.18;
              let best = 0.18;
              for (const f of [0, 5.94, 11.88]) if (0.18 + f <= cur + 0.8) best = Math.max(best, 0.18 + f);
              return best;
            }
          }
        }
      }
      // 东山洋楼 A：室内多层 + 楼梯坡道
      {
        const ylb = (this as any).yanglouB as
          | { x: number; z: number; hw: number; hd: number; floors: number[]; stair: { x0: number; x1: number; z0: number; z1: number; top: number } }
          | undefined;
        if (ylb && Math.abs(px - ylb.x) < ylb.hw && Math.abs(pz - ylb.z) < ylb.hd) {
          const st2 = (ylb as any).stair2 as { x0: number; x1: number; z0: number; z1: number; base: number; top: number } | undefined;
          if (st2 && px > st2.x0 && px < st2.x1 && pz > st2.z0 && pz < st2.z1) {
            const t2 = Math.min(1, Math.max(0, (st2.z1 - pz) / (st2.z1 - st2.z0)));
            return st2.base + (st2.top - st2.base) * t2;
          }
          const st = ylb.stair;
          if (px > st.x0 && px < st.x1 && pz > st.z0 && pz < st.z1) {
            const t = Math.min(1, Math.max(0, (st.z1 - pz) / (st.z1 - st.z0)));
            return 0.18 + (st.top - 0.18) * t;
          }
          const cur2 = typeof py === 'number' ? py : 0.18;
          let best2 = 0.18;
          for (const fy of ylb.floors) if (fy <= cur2 + 0.75 && fy > best2) best2 = fy;
          return best2;
        }
        const yl = (this as any).yanglouA as
          | { x: number; z: number; hw: number; hd: number; floors: number[]; stair: { x0: number; x1: number; z0: number; z1: number; top: number } }
          | undefined;
        if (yl && Math.abs(px - yl.x) < yl.hw && Math.abs(pz - yl.z) < yl.hd) {
          const st = yl.stair;
          if (px > st.x0 && px < st.x1 && pz > st.z0 && pz < st.z1) {
            const t = Math.min(1, Math.max(0, (st.z1 - pz) / (st.z1 - st.z0)));
            return 0.18 + (st.top - 0.18) * t;
          }
          const cur = typeof py === 'number' ? py : 0.18;
          let best = 0.18;
          for (const fy of yl.floors) if (fy <= cur + 0.75 && fy > best) best = fy;
          return best;
        }
      }
      const terrace = this.cjcGround(px, pz);
      if (terrace !== null) return terrace;
      // 站体高度：只在下沉矩形内返回站台标高，其余一律地面 0.18（避免站厅旁的空洞与坡道穿模）
      const dx = px - this.origin.x;
      // 三块区域：地下站体（deckY） / 地面站厅（0.45） / 其余地面（0.18）
      const sb = (this as any).stationBox as { minX: number; maxX: number; minZ: number; maxZ: number } | undefined;
      if (sb && px > sb.minX - 1 && px < sb.maxX + 1 && pz > sb.minZ - 1 && pz < sb.maxZ + 1) return this.deckY;
      const hallZ = Math.abs(pz - this.origin.z) < 14;
      if (hallZ && dx >= -6 && dx <= 64) return this.groundStation ? 0.15 : 0.45;   // 地面站厅
      const sbEast = sb ? sb.maxX : this.origin.x - 40;
      if (hallZ && px > sbEast && dx < -6) {
        // 站体与站厅之间的坡道
        const t = Math.min(1, Math.max(0, (px - sbEast) / 14));
        return this.deckY + ((this.groundStation ? 0.15 : 0.45) - this.deckY) * t;
      }
      return 0.18;
    };
    const sp = this.stationParams as any;
    if (sp.start === 'street') { if (this.station === 'XL' && this.landmarkAt) { player.teleport(this.landmarkAt.x, this.origin.z - 2, 0, 0); } else if (this.station === 'CJC' && this.landmarkAt) { player.teleport(this.landmarkAt.x, this.origin.z - 12, 0, 0); } else { player.teleport(this.origin.x + 75, this.origin.z, -Math.PI / 2, 0); } player.position.y = 0.18; this.zone = 'street'; this.setGuideGoals(); }
    else if (this.arriveInCar) { player.teleport(this.origin.x - 18, this.origin.z + 6.8, -Math.PI / 2, 0); player.position.y = this.deckY; ui.toast('列车到站，车门已打开', 'ok', 3000); } else { player.teleport(this.origin.x - 18, this.origin.z, -Math.PI / 2, 0); player.position.y = this.deckY; }
    const carried = takeCar();
    if (carried) {
      if (this.carGroup) this.carGroup.removeFromParent();
      carried.removeFromParent();
      carried.position.set(this.origin.x - 18, this.deckY, this.trainZ || (this.origin.z + 11.2));
      this.scene.add(carried); this.carGroup = carried; this.decorateCar(carried as THREE.Group);
      if (this.trainRoot) this.trainRoot.visible = false;
    }
    this.zone = 'station';
    ui.showHud(true, 'walk'); this.setZone();
    ui.toast(this.stationName.zh + ' · 站台 → 站厅 → 出站', 'info', 5000);
    // XMK 是黄昏强逆光 + 大面灰白寺院：0.9 会整栋过曝，压到 0.72 才留得住瓦和木构的层次
    engine.setCityPost(true); engine.setExposure(this.station === 'XMK' ? 0.72 : this.station === 'LSLY' ? 0.80 : this.station === 'TYXL' ? 0.82 : 0.84);
    engine.setGrade(this.station === 'XMK'
      ? { saturation: 1.04, contrast: 1.12, vignette: 0.20, tint: [1.0, 0.995, 0.985], shadowTint: [0.80, 0.89, 1.14], highlightTint: [1.08, 1.03, 0.95] }
      : this.station === 'LSLY'
        ? { saturation: 1.04, contrast: 1.10, vignette: 0.18, tint: [1.0, 0.995, 0.985], shadowTint: [0.80, 0.89, 1.14], highlightTint: [1.06, 1.02, 0.94] }
      : this.station === 'TYXL'
        ? { saturation: 1.0, contrast: 1.09, vignette: 0.17, tint: [1.01, 0.998, 1.01], shadowTint: [0.79, 0.87, 1.12], highlightTint: [1.02, 1.0, 1.0] }
        : { saturation: 1.02, contrast: 1.06, vignette: 0.12, tint: [1.0, 1.0, 1.0], shadowTint: [0.82, 0.90, 1.10], highlightTint: [1.0, 1.0, 1.0] });   // 晴天中性光，去黄调
    engine.setLook({ toneMapping: THREE.ACESFilmicToneMapping, exposure: this.station === 'XMK' ? 0.72 : this.station === 'LSLY' ? 0.80 : 0.84, bloom: { strength: 0.05, radius: 0.4, threshold: 1.2 } });
    // 扶梯：上行 / 下行两个独立交互点（不再用"切换方向"，避免只看到上行）
    {
      const ride = (down: boolean) => {
        if (this.ride) return;                       // 已在乘梯中：忽略重复触发
        this.ride = {
          from: this.ctx.player.position.clone(),
          to: down
            ? new THREE.Vector3(this.origin.x - 20, this.deckY, this.origin.z)
            : new THREE.Vector3(this.origin.x + 22, 0.45, this.origin.z),
          t: 0,
          down,
        };
        this.ctx.ui.toast(down ? '扶梯下行中…' : '扶梯上行中…', 'info', 1600);
      };
      this.ctx.interactor.add({
        id: 'escalator-up', kind: 'generic',
        position: new THREE.Vector3(this.origin.x + 9.0, this.deckY, this.origin.z), radius: 4.2,
        label: () => '乘扶梯上行 · 到站厅', onActivate: () => ride(false),
      });
      this.ctx.interactor.add({
        id: 'escalator-down', kind: 'generic',
        position: new THREE.Vector3(this.origin.x + 13.0, 0.45, this.origin.z), radius: 4.2,
        label: () => '乘扶梯下行 · 到站台', onActivate: () => ride(true),
      });
    }
    for (const off of [-52, 16]) this.ctx.interactor.add({ id: 'train-board-' + off, kind: 'door', position: new THREE.Vector3(this.origin.x + off, -7.8, this.trainZ - 1.3), radius: 3.4, label: () => '上车 / 下车', onActivate: () => this.boardTrain() });
    // 对向列车车门（z 偏移 −7m），上车后方向相反
    for (const off of [-52, 16]) this.ctx.interactor.add({
      id: 'train-board2-' + off, kind: 'door',
      position: new THREE.Vector3(this.origin.x + off, this.deckY, this.trainZ - 8.3),
      radius: 3.4,
      label: () => '上车 · 对向列车（往 ' + (this.boardNextName(-1) ?? '反方向') + '）',
      onActivate: () => { (this as any).trainDir = -((this as any).trainDir ?? 1); this.boardTrain(); },
    });
    const arr = this.ctx.line.stations;
    const idx = arr.findIndex((x) => x.key === this.station);
    let ni = idx + 1; while (ni < arr.length && !arr[ni].explorable) ni++;
    if (ni >= arr.length) { ni = idx - 1; while (ni >= 0 && !arr[ni].explorable) ni--; }
    const next = ni >= 0 && ni < arr.length ? arr[ni] : (arr[idx + 1] ?? arr[idx - 1]);
    this.trainDir = ni >= 0 && ni < arr.length && ni > idx ? 1 : -1;
    this.departStops = ni > idx ? arr.slice(idx + 1, ni).map((x) => x.key) : ni >= 0 && ni < idx ? arr.slice(ni + 1, idx).reverse().map((x) => x.key) : [];
    if (next && this.carGroup) this.ctx.interactor.add({ id: 'depart', kind: 'door', position: new THREE.Vector3(this.origin.x - 18, -7.4, this.trainZ - 1.3), radius: 4.5, label: () => '发车 → ' + (next.name?.zh || next.key), onActivate: () => { this.departing = true; this.departT = 0; this.departNext = next.key; this.preparedNext = this.departStops.length > 0 ? this.ctx.nav.prepare('stop', { station: this.departStops[0], remaining: this.departStops.slice(1), destination: next.key }) : this.ctx.nav.prepare('stationworld', { station: next.key, start: 'platform' }); this.ctx.ui.toast('车门关闭，列车启动', 'info', 2200); } });
    this.ctx.interactor.add({ id: 'train-board', kind: 'door', position: new THREE.Vector3(this.origin.x - 18, -7.8, this.origin.z + 5.8), radius: 4.0, label: () => '上车 / 下车', onActivate: () => this.boardTrain() });
    if (!this.arriveInCar) {
      this.trainState = 'waiting'; this.trainCountdown = 150;   // 约 2.5 分钟一班 this.trainTimer = 0;
      if (this.trainRoot) { this.trainRoot.visible = false; this.trainRoot.position.x = this.trainStopX - 160; }
      if (this.carGroup) this.carGroup.visible = false;
    } else { this.trainState = 'atPlatform'; if (this.carGroup) this.carGroup.visible = true; }
    if (!this.boardCanvas) {
      const c = document.createElement('canvas'); c.width = 1024; c.height = 280; this.boardCanvas = c;
      this.boardTex = new THREE.CanvasTexture(c); this.boardTex.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 2.3), new THREE.MeshStandardMaterial({ map: this.boardTex, roughness: 0.5, emissive: 0x222222, emissiveMap: this.boardTex, emissiveIntensity: 0.35 }));
      m.position.set(this.origin.x - 8, -4.2, this.origin.z); m.rotation.y = -Math.PI / 2; this.boardMesh = m; this.scene.add(m);
    }
    if (!this.boardEl) {
      const el = document.createElement('div');
      el.style.cssText = 'position:fixed;left:50%;top:78px;transform:translateX(-50%);z-index:40;pointer-events:none;background:rgba(16,26,32,.88);border-left:4px solid #e0b93f;color:#eef2ee;padding:10px 16px;border-radius:6px;font:13px/1.45 system-ui,sans-serif;min-width:300px;box-shadow:0 6px 24px rgba(0,0,0,.35)';
      document.body.appendChild(el); this.boardEl = el;
    }
    this.drawBoard();
    this.state = 'ready';
  }

  /** Two street-front stalls per district: one local shop / heritage counter, one restaurant. */
  private addStalls(ex: number, ez: number, front: number) {
    const shops = this.stData?.shops ?? [];
    const restaurant = shops.find((s) => s.kind === 'restaurant');
    const store = shops.find((s) => s.kind === 'shop' || s.kind === 'mall' || s.kind === 'temple');
    const picks = [restaurant, store].filter(Boolean) as Shop[];
    picks.forEach((shop, i) => {
      const x = ex + 50 + i * 11;
      const z = ez + front - 2.5;
      this.makeStall(shop, x, z, i === 0 ? 'restaurant' : 'shop');
    });
  }

  private makeStall(shop: Shop, x: number, z: number, kind: 'restaurant' | 'shop') {
    const scene = this.scene;
    const g = new THREE.Group(); g.position.set(x, 0.18, z); g.rotation.y = Math.PI; scene.add(g);
    const wood = new THREE.MeshStandardMaterial({ color: 0x70452f, roughness: 0.8 });
    const cream = new THREE.MeshStandardMaterial({ color: 0xe5d7bd, roughness: 0.85 });
    const green = new THREE.MeshStandardMaterial({ color: 0x3f5c46, roughness: 0.8 });
    const red = new THREE.MeshStandardMaterial({ color: 0x9b3429, roughness: 0.8 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xb89552, roughness: 0.45, metalness: 0.3 });
    const counter = new THREE.Mesh(new THREE.BoxGeometry(5.4, 1.05, 1.1), wood); counter.position.set(0, 0.55, 0); counter.castShadow = true; g.add(counter);
    const top = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.12, 1.4), cream); top.position.set(0, 1.1, 0); g.add(top);
    const back = new THREE.Mesh(new THREE.BoxGeometry(5.8, 2.9, 0.18), wood); back.position.set(0, 1.65, -0.9); g.add(back);
    for (const sx of [-2.75, 2.75]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.8, 0.18), wood); p.position.set(sx, 1.6, 0.35); g.add(p); }
    const awning = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.16, 2.2), kind === 'restaurant' ? red : green); awning.position.set(0, 3.15, 0.35); awning.rotation.x = -0.12; g.add(awning);
    for (let i = 0; i < 9; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.06), i % 2 ? cream : brass); s.position.set(-2.4 + i * 0.6, 3.05, 1.3); g.add(s); }
    const title = textBoard(
      [{ text: L(shop.name), size: 64, color: '#f4ead2', weight: 700 }, { text: kind === 'restaurant' ? '本地美食 · LOCAL FOOD' : '非遗体验 · HERITAGE CRAFT', size: 26, color: '#d8c8a5' }],
      1024, 230, kind === 'restaurant' ? '#6f3027' : '#2f4c3b',
    );
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 1.1), new THREE.MeshStandardMaterial({ map: title, roughness: 0.6 }));
    sign.position.set(0, 2.55, 0.8); g.add(sign);
    if (kind === 'restaurant') {
      for (let i = -1; i <= 1; i++) { const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.14, 14), cream); bowl.position.set(i * 1.2, 1.2, 0.2); g.add(bowl); const soup = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 14), new THREE.MeshStandardMaterial({ color: 0xc98d4d, roughness: 0.7 })); soup.position.set(i * 1.2, 1.28, 0.2); g.add(soup); }
      for (const sx of [-2.0, 2.0]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), red); l.scale.y = 1.2; l.position.set(sx, 2.3, 0.7); g.add(l); }
    } else {
      for (let i = 0; i < 4; i++) { const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.4, 0.4), i % 2 ? brass : cream); box.position.set(-1.8 + i * 1.2, 1.35, 0.15); g.add(box); }
    }
    const role = kind === 'restaurant' ? 'waiter' : 'owner';
    const owner = new Character(outfitFor(role as any, 71 + (this.station.length % 7) + (kind === 'restaurant' ? 0 : 3)), 7);
    owner.position.set(x, 0.18, z - 1.35); owner.rotation.y = Math.PI; owner.activity = 'talk';
    owner.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    scene.add(owner); this.people.push(owner);
    const at = new THREE.Vector3(x, 0.18, z - 2.7);
    this.ctx.interactor.add({
      id: 'stall-' + shop.id, kind: 'shop', position: at, radius: 3.2, needsFacing: false,
      label: () => kind === 'restaurant' ? '和店主聊聊 · 点单' : '和店主聊聊 · 非遗手作',
      onActivate: () => { void this.openStall(shop, kind, x, z); },
    });
  }

  private async openStall(shop: Shop, kind: 'restaurant' | 'shop', x: number, z: number) {
    if (!this.stData) return;
    try {
      const com = await this.ctx.api.commerce();
      this.ctx.ui.toast(kind === 'restaurant' ? '店主：坐低慢慢食，试下本地招牌。' : '店主：呢度有广府非遗手作，边睇边试。', 'ok', 2600);
      if (kind === 'restaurant') {
        openMenu(this.ctx.ui, {
          api: this.ctx.api, station: this.stData, shop, rates: com.currencyRates,
          onOrder: (_order, paid) => {
            this.serveDish(x, z);
            this.ctx.ui.toast('已付 ¥' + paid + ' 游戏币 · 店主：慢慢食，广州味。', 'ok', 4200);
          },
        });
      } else {
        openShop(this.ctx.ui, { api: this.ctx.api, station: this.stData, shop, disclosure: com.disclosure, rates: com.currencyRates });
        this.ctx.ui.toast('店主：呢度有广府非遗手作，买件手信再走。', 'ok', 3600);
      }
    } catch {
      this.ctx.ui.toast('店主暂时行开咗，等阵再来。', 'warn');
    }
  }

  private serveDish(x: number, z: number) {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.28, 0.16, 16), new THREE.MeshStandardMaterial({ color: 0xeee4cf, roughness: 0.7 }));
    bowl.position.set(x, 1.2, z - 0.3); this.scene.add(bowl);
    const food = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.04, 16), new THREE.MeshStandardMaterial({ color: 0xc98d4d, roughness: 0.65 }));
    food.position.set(x, 1.29, z - 0.3); this.scene.add(food);
    const steam = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.02, 5, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }));
    steam.rotation.x = Math.PI / 2; steam.position.set(x, 1.55, z - 0.3); this.scene.add(steam);
  }

  private setGuideGoals() {
    if (!this.guide) return;
    const ex = this.origin.x + 70; const zh = this.stationName.zh.replace('站', '');
    this.guide.setGoals(this.zone === 'street' ? [
      { id: 'culture', text: () => '前往人文地标 · ' + (this.landmarkSpec?.name ?? zh + '人文'), at: () => this.landmarkAt ? { x: this.landmarkAt.x, z: this.landmarkAt.z } : { x: ex + 92, z: this.origin.z + 12 }, near: 6, arrived: () => '已到达 ' + (this.landmarkSpec?.name ?? '人文地标') },
      { id: 'shop', text: () => '逛一逛 · 便利店/店铺', at: () => ({ x: ex + 42, z: this.origin.z - 8 }), near: 4, arrived: () => '到店门口了' },
      { id: 'back', text: () => '返回地铁站 · 站厅', at: () => ({ x: ex - 10, z: this.origin.z }), near: 5, arrived: () => '回到出站口' },
    ] : []);
    if (this.boardEl) this.boardEl.style.display = this.zone === 'street' ? 'none' : '';
  }

  private setZone() {
    this.ctx.ui.setLocation({ zh: this.stationName.zh + '站', en: this.stationName.en + ' · station world' }, this.zone === 'station' ? { zh: '站台 / 站厅', en: 'Platform / Concourse' } : { zh: '真实街区', en: 'Real street' });
    this.setGuideGoals();
  }

  private boundaryWarnAt = 0;
  private boundaryCool = 0;

  update(dt: number, time: number) {
    // 扶梯载人推进（并入主循环，避免独立 rAF 泄漏）
    if (this.ride) {
      this.ride.t += dt / 3;
      const k = Math.min(1, this.ride.t);
      const e = k * k * (3 - 2 * k);
      this.ctx.player.position.lerpVectors(this.ride.from, this.ride.to, e);
      if (k >= 1) {
        this.zone = this.ride.down ? 'station' : 'street';
        this.ctx.ui.setLocation({ zh: this.stationName.zh + '站', en: this.stationName.en + ' · station world' },
          this.ride.down ? { zh: '地下站台', en: 'Platform' } : { zh: '真实街区', en: 'Real street' });
        this.ctx.ui.toast(this.ride.down ? '已到站台层' : '已到站厅', 'info', 1600);
        this.ride = null;
      }
    }
    // 软边界：走到 240m 外提示「前方街区未开放」，并缓慢回推，不再硬撞
    if (this.zone === 'street' && !this.departing) {
      const px = this.ctx.player.position.x, pz = this.ctx.player.position.z;
      const dx = px - this.origin.x, dz = pz - (this.origin.z - 140);
      const dOff = Math.max(Math.abs(dx) - 240, Math.abs(dz) - 200, 0);
      if (dOff > 0) {
        this.boundaryCool -= dt;
        if (this.boundaryCool <= 0) {
          this.boundaryCool = 6;
          this.ctx.ui.toast('前方街区暂未开放，请沿指引前往地标', 'warn', 2600);
        }
        const k = Math.min(1, dOff / 40) * dt * 6;
        this.ctx.player.position.x -= Math.sign(dx) * k * (Math.abs(dx) > 240 ? 1 : 0);
        this.ctx.player.position.z -= Math.sign(dz) * k * (Math.abs(dz) > 200 ? 1 : 0);
      }
    }
    if (this.farLod.length) {
      const px = this.ctx.player.position.x;
      for (const f of this.farLod) f.m.visible = Math.abs(px - f.x) > 90;
    }
    this.ctx.player.update(dt);
    if (this.trainState === 'waiting') {
      this.trainCountdown -= dt;
      const sec = Math.ceil(this.trainCountdown); if (sec !== this.lastBoardSec) { this.lastBoardSec = sec; this.drawBoard(); }
      if (this.trainCountdown <= 0) { this.trainState = 'arriving'; this.trainTimer = 0; this.drawBoard(); if (this.trainRoot) { this.trainRoot.visible = true; this.trainRoot.position.x = this.trainStopX - 150; } }
    } else if (this.trainState === 'arriving') {
      this.trainTimer += dt; const k = Math.min(1, this.trainTimer / 7);
      if (this.trainRoot) this.trainRoot.position.x = (this.trainStopX - 150) + 150 * k;
      if (k >= 1) { this.trainState = 'atPlatform'; if (this.carGroup) this.carGroup.visible = true; this.drawBoard(); }
    }
    // 对向列车（第二方向）：独立倒计时与状态机，靠站时显形
    {
      const c2 = (this as any).carGroup2 as THREE.Object3D | undefined;
      const st2 = (this as any).trainState2 as string | undefined;
      if (c2 && st2) {
        if (st2 === 'waiting') {
          (this as any).trainCountdown2 -= dt;
          if ((this as any).trainCountdown2 <= 0) {
            (this as any).trainState2 = 'arriving';
            (this as any).trainTimer2 = 0;
          }
        } else if (st2 === 'arriving') {
          (this as any).trainTimer2 = ((this as any).trainTimer2 ?? 0) + dt;
          const k2 = Math.min(1, (this as any).trainTimer2 / 7);
          c2.visible = true;
          c2.position.x = (this.trainStopX - 18) - 150 * (1 - k2);
          if (k2 >= 1) (this as any).trainState2 = 'atPlatform';
        }
      }
    }
    if (this.departing) {
      this.departT += dt;
      const dx = dt * 6.5;
      this.ctx.player.position.x -= dx;
      if (this.carGroup) this.carGroup.position.x -= dx;
      if (this.trainRoot) this.trainRoot.position.x -= dx;
      if (this.departT > 5.0 && this.departNext) {
        this.departing = false;
        if (this.carGroup) carryCar(this.carGroup as THREE.Group);
        if (this.preparedNext) {
          (this.preparedNext.params as any).handoff = true;
          this.ctx.nav.handoff(this.preparedNext, { blink: false }).then((ok) => { if (!ok) this.ctx.nav.ride({ from: this.station, to: this.departNext! }); });
        } else this.ctx.nav.ride({ from: this.station, to: this.departNext });
      }
      return;
    }
    this.concourse?.animate(dt);
    this.guide?.update(dt);
    if (this.cjcDoors.length) {
      const dist = Math.hypot(this.ctx.player.position.x - this.cjcGate.x, this.ctx.player.position.z - this.cjcGate.z);
      const target = dist < 14 ? 1 : 0;
      for (const d of this.cjcDoors) {
        const want = target * (d.dir * 1.2);
        d.pivot.rotation.y += (want - d.pivot.rotation.y) * Math.min(1, dt * 2.6);
      }
      // only a shut gate blocks: open leaves must not leave an air wall behind
      const shut = Math.abs(this.cjcDoors[0].pivot.rotation.y) < 0.25;
      for (const s of this.cjcDoorSegs) s.enabled = shut;
    }
    if (this.cjcSideHalls.length) {
      const p = this.ctx.player.position;
      for (const h of this.cjcSideHalls) {
        const near = Math.hypot(p.x - h.x, p.z - h.z) < 9;
        for (const leaf of h.leaves) {
          const want = near ? (leaf.userData.dir as number) : 0;
          leaf.rotation.y += (want - leaf.rotation.y) * Math.min(1, dt * 2.4);
        }
        for (const seg of h.segs) seg.enabled = !near;
      }
    }
    const trainZ = this.trainZ || (this.origin.z + 11.2);
    const insideTrain = Math.abs(this.ctx.player.position.z - trainZ) < 1.5 && this.ctx.player.position.x > this.origin.x - 30 && this.ctx.player.position.x < this.origin.x - 6;
    if (this.trainRoot) this.trainRoot.visible = (this.trainState !== 'waiting') && !insideTrain;
    if (this.carGroup) this.carGroup.visible = insideTrain || (this.trainState === 'atPlatform' && Math.abs(this.ctx.player.position.z - trainZ) < 4.2);
    const nearTrain = Math.abs(this.ctx.player.position.z - (this.trainZ - 1.3)) < 4 && Math.abs(this.ctx.player.position.x - (this.origin.x - 18)) < 26;
    for (const d of this.trainDoors) { const target = nearTrain ? d.dir * 0.85 : 0; d.obj.position.x += (d.base + target - d.obj.position.x) * Math.min(1, dt * 6); }
    for (const tex of this.escalatorMaps) tex.offset.y += dt * 0.9;
    const pp = this.ctx.player.position;
    const onEsc = pp.x > this.origin.x && pp.x < this.origin.x + 11 && pp.y < 0.1;
    if (onEsc) {
      this.ctx.player.yaw = this.escalatorDir > 0 ? -Math.PI / 2 : Math.PI / 2;
      this.ctx.player.pitch = 0;
      pp.z += (this.origin.z - pp.z) * Math.min(1, dt * 8);
      this.ctx.player.opts.eyeHeight = 1.55;
      pp.x += dt * 2.2 * this.escalatorDir;
    } else if (this.ctx.player.opts.eyeHeight === 1.55) this.ctx.player.opts.eyeHeight = 1.6;
    if (this.handrailTex) this.handrailTex.offset.x += dt * 0.55 * this.escalatorDir;
    for (const m of this.handrailMarkers) {
      m.position.x += dt * 2.2 * this.escalatorDir;
      if (m.position.x > this.origin.x + 11) m.position.x = this.origin.x;
      if (m.position.x < this.origin.x) m.position.x = this.origin.x + 11;
      const tt = (m.position.x - this.origin.x) / 11; m.position.y = this.deckY + ((this.groundStation ? 0.45 : 0) - this.deckY) * tt + 0.9;
    }
    this.signalT = (this.signalT + dt) % 14;
    for (const sg of this.signals) { const ph = (this.signalT + sg.offset) % 14; sg.red.emissiveIntensity = ph >= 8.4 ? 1.4 : 0.08; sg.green.emissiveIntensity = ph < 7 ? 1.4 : 0.08; }
    const z = this.ctx.player.position.z;
    const x = this.ctx.player.position.x;
    if (this.entryMask) {
      const k = Math.min(1, Math.max(0, (this.origin.x + 15 - x) / 3));
      (this.entryMask.material as THREE.MeshBasicMaterial).opacity = k * 0.62;
      this.entryMask.visible = k > 0.015;
    }
    if (this.concourseGroup) this.concourseGroup.visible = this.ctx.player.position.y > -0.5 && x < this.origin.x + 72;
    const gd = (this as any).gxDoors as THREE.Object3D | undefined;
    if (gd) {
      const target = (this as any).gxDoorOpen ? 1 : 0;
      (this as any).gxDoorT += (target - (this as any).gxDoorT) * Math.min(1, dt * 4);
      const a = (this as any).gxDoorT * (Math.PI * 100 / 180);
      // 铰链在门扇自身的节点上：gltf.scene 只是容器，要转到它的子节点才是绕铰链
      const leafOf = (n: THREE.Object3D) => (n.children[0] ?? n) as THREE.Object3D;
      const k0 = leafOf(gd.children[0]); const k1 = leafOf(gd.children[1]);
      if (k0) k0.rotation.y = a;
      if (k1) k1.rotation.y = -a;
    }
    const pbox = (this as any).lslyParkBox as THREE.Box3 | undefined;
    const inPark = !!pbox && x > pbox.min.x && x < pbox.max.x && z > pbox.min.z - 10 && z < pbox.max.z;
    const next = inPark ? 'street' : (x < this.origin.x + 70 ? 'station' : 'street');
    if (next !== this.zone) { this.zone = next; this.setZone(); }
    const near = Math.abs(z - (this.origin.z + 8)) < 4;
    this.flaps.forEach((f) => { const t = near ? f.dir * 1.3 : 0; f.pivot.rotation.y += (t - f.pivot.rotation.y) * Math.min(1, dt * 7); });
    this.people.forEach((p, i) => { p.stride = (p.stride ?? 0) + dt * 0.8; p.update(dt); if (p.activity === 'walk') { p.position.z = Math.min(this.origin.z + 32, Math.max(this.origin.z + 3, p.position.z + Math.sin(time * 0.3 + i) * dt * 1.2)); p.rotation.y = Math.PI * 0.5; } });
    const carInCrossing = this.crossings.some((cx) => this.traffic.some((c) => Math.abs(c.g.position.x - cx) < 8));
    const carApproaching = this.crossings.some((cx) => this.traffic.some((c) => c.v > 0.4 && (c.dir > 0 ? c.g.position.x < cx - 2 && cx - c.g.position.x < 22 : c.g.position.x > cx + 2 && c.g.position.x - cx < 22)));
    for (const w of this.streetWalkers) {
      const pedRed = ((this.signalT + (this.signals[w.crossIdx]?.offset ?? 0)) % 14) >= 8.4;
      if (w.cross && w.idx === 2 && (!pedRed || carInCrossing || carApproaching)) {
        const q = w.queue; const qx = q.x - w.c.position.x, qz = q.z - w.c.position.z, qd = Math.hypot(qx, qz);
        if (qd > 0.05) { const step = Math.min(qd, 1.2 * dt) / qd; w.c.position.x += qx * step; w.c.position.z += qz * step; w.c.rotation.y = Math.atan2(-qx, -qz); }
        w.c.activity = 'idle'; w.c.update(dt); continue;
      }
      if (w.wait > 0) { w.wait -= dt; w.c.activity = 'idle'; }
      else {
        w.c.activity = 'walk';
        const tgt = w.points[w.idx]; const dx = tgt.x - w.c.position.x, dz = tgt.z - w.c.position.z; const dist = Math.hypot(dx, dz);
        if (dist < 0.22) { w.idx = (w.idx + 1) % w.points.length; w.wait = w.points.length === 3 && w.idx !== 0 ? 0.8 : 0; }
        else { const step = Math.min(dist, w.speed * dt) / Math.max(0.001, dist); w.c.position.x += dx * step; w.c.position.z += dz * step; w.c.rotation.y = Math.atan2(-dx, -dz); }
      }
      w.c.stride = (w.c.stride ?? 0) + dt * 0.9; w.c.update(dt);
    }
    for (const c of this.traffic) {
      let v = c.speed;
      let toStop = 999; let nearestCross = 0;
      this.crossings.forEach((cx, i) => { const d = c.dir > 0 ? cx - 3 - c.g.position.x : c.g.position.x - (cx + 3); if (d > 0 && d < toStop) { toStop = d; nearestCross = i; } });
      const carPhase = ((this.signalT + (this.signals[nearestCross]?.offset ?? 0)) % 14);
      if (carPhase >= 7 && toStop < 13) v = 0;
      for (const o of this.traffic) if (o !== c && o.dir === c.dir) {
        const gap = c.dir > 0 ? o.g.position.x - c.g.position.x : c.g.position.x - o.g.position.x;
        if (gap > 0 && gap < 7) v = Math.min(v, Math.max(0, (gap - 3) * 0.7));
      }
      c.v = v;
      c.g.position.x += c.dir * v * dt;
      if (c.g.position.x > c.max) { c.dir = -1; c.turn = 1.6; } if (c.g.position.x < c.min) { c.dir = 1; c.turn = 1.6; }
      c.g.rotation.y = c.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
      const tail = (c.g.userData.tailMats as THREE.MeshStandardMaterial[] | undefined)?.[0]; if (tail) tail.emissiveIntensity = v < c.speed * 0.55 ? 1.35 : 0.35;
      c.turn = Math.max(0, c.turn - dt); const blink = c.turn > 0 && Math.sin((1.6 - c.turn) * 14) > 0 ? 1.25 : 0.06;
      const tl = c.g.userData.turnL as THREE.MeshStandardMaterial | undefined; const tr = c.g.userData.turnR as THREE.MeshStandardMaterial | undefined;
      if (tl && tr) { tl.emissiveIntensity = c.dir < 0 ? blink : 0.06; tr.emissiveIntensity = c.dir > 0 ? blink : 0.06; }
    }
  }

  leave() { this.ctx.engine.setCityPost(false); this.guide?.dispose(); this.guide = null; if (this.boardEl) { this.boardEl.remove(); this.boardEl = null; } this.ctx.player.opts.walkSpeed = this.prevWalk; this.ctx.player.opts.runSpeed = this.prevRun; this.ctx.player.opts.eyeHeight = this.prevEye; }
  dispose() { disposeObject(this.scene); }
}

