import { buildPlatformShell } from '../world/platformShell';
import { ConcourseScene } from './ConcourseScene';
import * as THREE from 'three';
import { applyStationPalette, restyleStationNpcs } from '../world/stationStyle';
import type { GameScene, SceneContext, SceneParams, ProgressFn, Prepared, TrainPose } from './types';
import type { LineStation, NpcDef, Station } from '../api/types';
import { CollisionWorld } from '../core/Collision';
import { disposeObject } from '../core/Assets';
import { bakeStatic } from '../core/bake';
import { clamp, damp, rng } from '../core/geo';
import { i18n, t, L } from '../core/i18n';
import type { Interactable } from '../core/Interactor';
import { Beacon } from '../world/markers';
import { NpcFigure } from '../world/npc';
import { Character, outfitFor } from '../world/character';
import { Sky, DUSK_SKY } from '../world/sky';
import { DUSK, DUSK_LOOK, loadDuskEnv } from '../world/dusk';
import { DEFAULT_LOOK } from '../core/Engine';
import { openExitBoard } from '../ui/panels/exitBoard';
import { openDialog } from '../ui/panels/dialog';
import { chime, rollingHum } from '../world/audio';
import { announce, stopAnnouncements } from '../world/announce';
import { h, clear } from '../ui/dom';
import { ACCEL, BRAKE, HANDOFF_DIST, VMAX, clock, nextStop, terminusOf } from '../world/train';
import { ESC, ESC_SPEED, HANDOVER_UP_X, RISE, STAIR_TOP_X, bandAt, bandWalls } from '../world/escalator';
import { softenHall } from '../world/style';
import { takeCar } from './carCarry';
import { dressHall } from '../world/hallDressing';
import { swallow } from '../core/log';
import { Guide, NavGrid, type GuideGoal } from '../world/guide';

const KIT = '/assets/export/kit/';
const SIGN = '/assets/textures/signage/';

/** Station-specific texture swaps by material name (docs/ASSETS.md section 4). */
const SWAPS: Array<[string, (k: string) => string]> = [
  ['M_Sign_StationName', (k) => `T_Sign_StationName_${k}`],
  ['M_PSD_Header_A', (k) => `T_PSD_Header_${k}_A`],
  ['M_PSD_Header_B', (k) => `T_PSD_Header_${k}_B`],
  ['M_Sign_Dir_AL', (k) => `T_Sign_Direction_${k}_AL`],
  ['M_Sign_Dir_AR', (k) => `T_Sign_Direction_${k}_AR`],
  ['M_Sign_Dir_BL', (k) => `T_Sign_Direction_${k}_BL`],
  ['M_Sign_Dir_BR', (k) => `T_Sign_Direction_${k}_BR`],
  ['M_PIS', (k) => `T_PIS_${k}`],
  ['M_LineMap', (k) => `T_LineMap_Poster_${k}`],
  ['M_Sign_Exit', (k) => `T_Sign_Exit_${k}`],
];

/** Train timetable on the platform (seconds / metres). */
const APPROACH = 260; // an arriving train starts this far out, nose still in the tunnel
const APPROACH_V = 16;
const APPROACH_TIME = (2 * APPROACH) / APPROACH_V; // constant braking to the stop
const FIRST_ETA = 50; // escalator arrival: first train in the player's direction ("1 minute")
const SECOND_ETA = 110; // ... and the other direction ("2 minutes")
const OTHER_ETA = 75; // arrived by train: the opposite direction
const HEADWAY = 150; // next train on a track after one leaves
const DWELL = 20; // doors open when nobody boards
const BOARD_CLOSE = 5; // doors close this long after the player boards
const LEAVE_CLOSE = 4; // ... after the player steps off
const GONE = 320; // a departed train is out of sight

interface DoorLeaf {
  obj: THREE.Object3D;
  closedX: number;
  dir: number; // -1 slides toward -X, +1 toward +X
}

interface ColliderJson {
  colliders: Array<{ name: string; kind: string; shape: 'box' | 'cylinder'; min?: number[]; max?: number[]; center?: number[]; radius?: number }>;
}

type TrainState = 'away' | 'arriving' | 'standing' | 'closing' | 'departing';

/**
 * One track beside the island platform. S = trains towards 广州东站 (three +Z, running +X), N = towards
 * 西塱 (three -Z, running -X), per docs/ASSETS.md. d = +1 / -1 is both the running direction along X and
 * the side of the platform the track is on.
 */
interface Track {
  side: 'N' | 'S';
  d: 1 | -1;
  term: LineStation;
  /** where a train leaving here stops next (next explorable station, else the terminus) */
  next: LineStation | null;
  psd: DoorLeaf[];
  gaps: Array<[number, number]>;
  psdZ: number | null;
  train: THREE.Object3D | null;
  doors: DoorLeaf[];
  stop: THREE.Vector3; // train origin when standing
  box0: THREE.Box3 | null; // train body when standing
  box: THREE.Box3 | null; // current
  cars: number[]; // car centres (world x when standing)
  state: TrainState;
  x: number; // offset from the stop along X
  v: number;
  t: number; // seconds in the current state
  brake: number;
  eta: number; // seconds until the next train stands here
  doorOpen: number;
  doorTarget: number;
  opened: boolean;
  aboard: boolean;
  /** arrived on this train and still aboard: it waits for the player to step off or press N */
  hold: boolean;
  boardedT: number;
  offT: number;
  jump: boolean;
  ride: Prepared<'ride'> | null;
  /** side a train comes in from (x sign): behind its running direction, except at a terminus (from ahead) */
  from: 1 | -1;
}

/**
 * Line 1 platform: the Blender station kit (one glb per platform type, signage swapped per station),
 * platform screen doors, and a train on each track that runs to a timetable: it drives in from the
 * tunnel, opens its doors, and leaves. The player can arrive on a train (handed over from the ride
 * while braking into the station), board one (handed back to the ride once it is in the tunnel), or
 * press N while aboard to go straight on to the next station.
 */
class PlatformScene implements GameScene<'platform'> {
  readonly id = 'platform' as const;
  readonly scene = new THREE.Scene();
  private collision = new CollisionWorld(4);
  private station!: Station;
  private params!: SceneParams['platform'];
  private anchors = new Map<string, THREE.Object3D>();
  private psdBySide: Record<'N' | 'S', DoorLeaf[]> = { N: [], S: [] };
  private gapsBySide: Record<'N' | 'S', Array<[number, number]>> = { N: [], S: [] };
  private psdZBySide: Record<'N' | 'S', number | null> = { N: null, S: null };
  private tracks: Track[] = [];
  /** the player's direction of travel: the track they arrive on, or the first train after the escalator */
  private side: 'N' | 'S' = 'S';
  private hintTimer = 0;
  private etaTimer = 0;
  private beacons: Beacon[] = [];
  private npcs: NpcFigure[] = [];
  private passengers: Array<{ c: Character; dir: number; x0?: number; x1?: number }> = [];
  /** people riding inside the trains */
  private riders: Array<{ c: Character; tr: Track }> = [];
  /** interactions are registered on enter(), so a platform prepared in the background stays inert */
  private items: Interactable[] = [];
  private envRT: THREE.WebGLRenderTarget | null = null;
  private sky: Sky | null = null;
  private fallback = false;
  private ground = false;
  private hum: ReturnType<typeof rollingHum> | null = null;
  private layer: HTMLElement | null = null;
  private pisEl: HTMLElement | null = null;
  private jumpBtn: HTMLElement | null = null;
  private pisKey = '';
  private offKey: (() => void) | null = null;
  private offLang: (() => void) | null = null;
  private handingOff = false;
  private retryAt = 0;
  /** an exit picked on the exit board is on its way (gate, street): the escalator must not hand over meanwhile */
  private exitUntil = 0;
  /** escalator step textures, scrolled each frame (+1 up, -1 down) */
  private steps: Array<{ tex: THREE.Texture; dir: number }> = [];
  /** the concourse above, loaded when the player heads for the escalators */
  private concourse: Prepared<'concourse'> | null = null;
  private mergedConcourse: ConcourseScene | null = null;
  /** 玩家上车后显示的车厢：行驶中用的那一节，避免到站后换成 kit 空壳（割裂 + 卡顿） */
  private rideCar: { obj: THREE.Object3D; tr: Track } | null = null;
  private mergedFloor: THREE.Mesh[] = [];
  private concourseZone = false;
  private hintShown = false;
  private live = false;
  private grid: NavGrid | null = null;
  private guide: Guide | null = null;
  private guideKey = '';
  private guideT = 0;

  constructor(private readonly ctx: SceneContext) {}

  /** The train the player is on, else the one on their side (kept for the regression scripts). */
  get train(): THREE.Object3D | null {
    return (this.tracks.find((tr) => tr.aboard) ?? this.primary())?.train ?? null;
  }

  private primary(): Track | undefined {
    return this.tracks.find((tr) => tr.side === this.side) ?? this.tracks[0];
  }

  async load(p: SceneParams['platform'], progress: ProgressFn) {
    this.params = p;
    this.side = p.direction === -1 ? 'N' : 'S';
    const { assets, api, line } = this.ctx;
    this.station = await api.station(p.station);
    this.ground = this.station.level === 'ground';
    progress(0.08);
    const base = KIT + (this.ground ? 'SM_platform_xl' : 'SM_platform_underground');
    let root: THREE.Object3D;
    if (await assets.exists(base + '.glb')) {
      // the GLTF is cached and shared between visits: bakeStatic and the door animation mutate the graph, so work on a copy
      root = (await assets.gltf(base + '.glb', (f) => progress(0.08 + f * 0.45))).scene.clone(true);
      try {
        this.addColliders(await assets.json<ColliderJson>(base + '.collision.json'));
      } catch {
        /* collider list optional */
      }
    } else {
      root = buildFallbackPlatform();
      this.fallback = true;
    }
    buildPlatformShell(root);
    root.name = 'platform';
    this.scene.add(root);
    this.indexPlatform(root);
    await this.swapSignage(root);
    const keep = (o: THREE.Object3D) => /^(PSD_[NS]_Door_\d+-\d+_[LR]|SPAWN_|ANCHOR_|TRAIN_|PED_|NPC_|COL_|SM_Escalator_(Up|Down))/.test(o.name);
    this.prepareEscalators(root);
    const baked = bakeStatic(root, keep);
    this.scene.add(baked.merged);
    progress(0.6);

    // one track per direction that has somewhere to go (no westbound track at 西塱)
    const order = line.stations.find((s) => s.key === this.station.key)?.order ?? 0;
    const last = line.stations.length - 1;
    const haveTrain = await assets.exists(KIT + 'SM_Train_L1.glb');
    for (const side of ['S', 'N'] as const) {
      if ((side === 'S' && order >= last) || (side === 'N' && order <= 0)) continue;
      const tr = this.makeTrack(side);
      // nothing beyond the platform behind a terminus track: its trains come in from the other end
      if ((side === 'S' && order <= 0) || (side === 'N' && order >= last)) tr.from = tr.d;
      if (haveTrain) await this.loadTrain(tr, (f) => progress(0.6 + f * 0.2));
      this.tracks.push(tr);
    }
    if (!this.tracks.some((tr) => tr.side === this.side) && this.tracks[0]) this.side = this.tracks[0].side;
    // the reflection probe below sees the train only when the player arrives on it (as before)
    for (const tr of this.tracks) if (tr.train) tr.train.visible = p.arrival === 'train' && tr.side === this.side;
    progress(0.85);
    await this.setupLights();
    this.addPeople();
    await this.addNpcs();
    this.addInteractions();
    // route grid for the guide over the platform floor (40 cm cells; the PSD door gaps are 1.9 m)
    this.grid = new NavGrid(this.collision, -75, -7.5, 75, 7.5, 0.4);
    // 所有站都把站厅并进同一个场景：站台 → 扶梯 → 站厅不再切场景（原先只有西塱这么做）
    await this.mergeConcourse();
    progress(1);
  }

  /** Xilang: keep one Scene from the platform to the concourse; the concourse floor is at RISE. */
  private async mergeConcourse() {
    const c = new ConcourseScene(this.ctx);
    await c.load({ station: this.station.key, arrival: 'escalator', direction: 1 }, () => {});
    const group = new THREE.Group();
    group.position.set(0, RISE + 0.05, 0);
    for (const child of [...c.scene.children]) group.add(child);
    group.traverse((o) => {
      const m = o as THREE.Mesh;
      if ((o as THREE.Light).isLight) { const l = o as THREE.Light; l.intensity *= 0.9; return; }
      if (!m.isMesh || !m.geometry) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      if (m.name === 'baked_M_Concourse_Ceiling') { m.visible = false; return; }
      if (!mat?.color) return;
      m.geometry.computeBoundingBox(); const bb = m.geometry.boundingBox; if (!bb) return;
      if (mat.color.getHex() === 0xd9d6d0 && bb.max.y - bb.min.y < 0.35) this.mergedFloor.push(m);
      if (mat.color.getHex() === 0xe8e6e1 && bb.max.x - bb.min.x > 50 && bb.max.y - bb.min.y > 2.5) {
        const wmat = mat.clone();
        wmat.onBeforeCompile = (shader) => {
          shader.vertexShader = 'varying vec3 vWallPos;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vWallPos = position;');
          shader.fragmentShader = 'varying vec3 vWallPos;\n' + shader.fragmentShader.replace('void main() {', 'void main() {\n  if (vWallPos.x > 5.0 && vWallPos.x < 10.0 && vWallPos.y < 3.6 && vWallPos.z > -2.6 && vWallPos.z < 2.6) discard;');
        };
        wmat.needsUpdate = true; m.material = wmat; return;
      }
      if ((mat.color.getHex() === 0xffffff || mat.color.getHex() === 0xb9bcbf) && bb.max.y > 9 && bb.max.x - bb.min.x > 20 && bb.max.z - bb.min.z > 8) m.visible = false;
    });
    // 站厅是室内：把环境反射压低，否则黄昏天空的金色会整片染在墙地面上
    group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      for (const raw of (Array.isArray(m.material) ? m.material : [m.material])) {
        const mat = raw as THREE.MeshStandardMaterial;
        if (!mat || !('envMapIntensity' in mat)) continue;
        mat.envMapIntensity = 0.5;
        mat.needsUpdate = true;
      }
    });
    // 点光源太贵：站厅自带的一堆灯只留最亮的两盏，其余交给厅内补光
    {
      const lights: THREE.PointLight[] = [];
      group.traverse((o) => { const l = o as THREE.PointLight; if (l.isPointLight) lights.push(l); });
      lights.sort((a, b) => b.intensity - a.intensity);
      for (const l of lights.slice(2)) l.removeFromParent();
    }
    this.scene.add(group);
    const ceilTex = await this.ctx.assets.texture('/assets/textures/surfaces/T_Ceiling_AluStrip.png', { srgb: true, repeat: [12, 4] }).catch(() => null);
    const ceilMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a2, roughness: 0.7, map: ceilTex ?? null });
    const cap = new THREE.Mesh(new THREE.BoxGeometry(80, 0.25, 30), ceilMat); cap.position.set(24, RISE + 4.3, 0); this.scene.add(cap);
    const soffit = new THREE.Mesh(new THREE.BoxGeometry(18, 0.22, 10), ceilMat); soffit.position.set(10, RISE + 3.35, 1.45); this.scene.add(soffit);
    const stripMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf4f8fa, emissiveIntensity: 1.7 });
    for (const x of [14, 24, 34, 44, 54]) for (const z of [-3.2, 3.2]) { const strip = new THREE.Mesh(new THREE.BoxGeometry(9, 0.05, 0.18), stripMat); strip.position.set(x, RISE + 4.1, z); this.scene.add(strip); }
    for (const s of c.collisionWorld.segments()) {
      const mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2;
      if (mx < 7.55 && mz > -2.5 && mz < 2.5) continue; // keep the escalator opening open
      this.collision.addSegment(s.ax, s.az, s.bx, s.bz, s.y0, s.y1);
    }
    // open the up-escalator top edge: bandWalls closes it for the two-scene version
    const clean = new CollisionWorld(4);
    for (const s of this.collision.segments()) {
      const mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2;
      if (Math.min(s.ax, s.bx) > 6.5 && Math.abs(mz) < 2.25) continue;   // 上行/下行扶梯 + 楼梯顶口都打开
      clean.addSegment(s.ax, s.az, s.bx, s.bz, s.y0, s.y1);
    }
    this.collision = clean;
    this.mergedConcourse = c;
    try { console.warn('[platform] 站厅材质收敛:', softenHall(group)); } catch (e) { swallow('platform.hallMat', e); }
    try {
      dressHall(this.scene, { name: '西塱', nameEn: 'Xilang', floorY: RISE + 0.05, hall: { minX: 7.6, maxX: 71, minZ: -13, maxZ: 13 }, exitDir: 1 });
    } catch (e) { swallow('platform.hallDressing', e); }
    for (const it of c.interactables) { it.position.y += RISE + 0.05; if (it.kind === 'exit') it.onActivate = () => { this.ctx.nav.stationworld(this.station.key, 'street'); }; this.items.push(it); }
    const hallAmb = new THREE.AmbientLight(0xdbe6f6, 0.42);   // 原来 0.95 把厅里照成一片平光，失去明暗层次 this.scene.add(hallAmb);
    // 站厅地面：给了铺装贴图，否则一大块纯色板在顶光下毫无质感（西朗站厅看起来"有光泽"就是因为它有地面纹理）
    const floorTex = await this.ctx.assets.texture('/assets/textures/surfaces/T_Ground_Paving.png', { srgb: true, repeat: [10, 5] }).catch(() => null);
    const hallFloor = new THREE.Mesh(new THREE.BoxGeometry(64.8, 0.08, 28), new THREE.MeshStandardMaterial({ color: floorTex ? 0xd2d5d6 : 0x9a958c, roughness: 0.86, map: floorTex ?? null }));
    hallFloor.position.set(39.6, RISE + 0.21, 0); hallFloor.receiveShadow = true; this.scene.add(hallFloor);
    // 站厅补光：站台的灯在 y=3 够不到 5m 以上的厅，不加就是一片平光
    for (const x of [12, 30, 48, 66]) {
      const l = new THREE.PointLight(0xe9f2ff, 26, 22, 1.8);
      l.position.set(x, RISE + 3.3, 0); this.scene.add(l);
    }
    // 两盏壁灯（对角布置）：半球光降下来之后靠它们补侧墙与柱子的受光面
    for (const [wx, wz] of [[18, -11.5], [54, 11.5]]) {
      const wl = new THREE.PointLight(0xeff5ff, 26, 18, 1.7);
      wl.position.set(wx, RISE + 2.35, wz); this.scene.add(wl);
      const fix = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.28, 1.5), new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.7, emissive: 0xeaf2ff, emissiveIntensity: 0.7 }));
      fix.position.set(wx, RISE + 2.55, wz); fix.rotation.y = Math.PI / 2; this.scene.add(fix);
    }
    // 灯箱/屏幕自发光：贴图本身就是面板内容，直接把 map 当 emissiveMap 用
    group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry) return;
      m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox; if (!bb) return;
      const sz = bb.getSize(new THREE.Vector3());
      const thin = Math.min(sz.x, sz.y, sz.z) < 0.5;
      for (const raw of (Array.isArray(m.material) ? m.material : [m.material])) {
        const mat = raw as THREE.MeshStandardMaterial;
        if (!mat || mat.emissiveMap) continue;
        if (mat.map && thin) {
          mat.emissiveMap = mat.map;
          mat.emissive = new THREE.Color(0xffffff);
          mat.emissiveIntensity = 0.55;
          mat.needsUpdate = true;
        } else if (mat.color && !mat.map && mat.color.b > 0.42 && mat.color.r < 0.3) {
          // 售票机/闸机的蓝色面板：给一点自发光，像亮着的屏幕
          mat.emissive = mat.color.clone().multiplyScalar(0.55);
          mat.emissiveIntensity = 0.9;
          mat.needsUpdate = true;
        }
      }
    });
    // 厅内对比度稍提一点，避免整片灰白
    this.ctx.engine.setGrade({ saturation: 1.05, contrast: 1.1, vignette: 0.2, tint: [1.0, 0.99, 0.98] });
  }

  private makeTrack(side: 'N' | 'S'): Track {
    const d = side === 'S' ? 1 : -1;
    const at = this.anchors.get(`TRAIN_${side}`);
    const stop = at ? at.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, -1.08, d * 7.6);
    const gaps = this.gapsBySide[side];
    return {
      side,
      d,
      term: terminusOf(this.ctx.line, d),
      next: nextStop(this.ctx.line, this.station.key, d),
      psd: this.psdBySide[side],
      gaps,
      psdZ: this.psdZBySide[side],
      train: null,
      doors: [],
      stop,
      box0: null,
      box: null,
      cars: carCentres(gaps),
      state: 'away',
      x: 0,
      v: 0,
      t: 0,
      brake: 1,
      eta: Infinity,
      doorOpen: 0,
      doorTarget: 0,
      opened: false,
      aboard: false,
      hold: false,
      boardedT: 0,
      offT: -1,
      jump: false,
      ride: null,
      from: -d as 1 | -1,
    };
  }

  private async loadTrain(tr: Track, progress: (f: number) => void) {
    const tg = await this.ctx.assets.gltf(KIT + 'SM_Train_L1.glb', progress);
    const train = tg.scene.clone(true);
    train.position.copy(tr.stop);
    // westbound trains stand on the N track facing -X (the car is symmetric, doors open on both sides)
    if (tr.side === 'N') train.rotation.y = Math.PI;
    this.scene.add(train);
    train.updateMatrixWorld(true);
    train.traverse((o) => {
      const m = /^DOOR_C\d+_\d+_([ab])$/.exec(o.name);
      if (m) tr.doors.push({ obj: o, closedX: o.position.x, dir: m[1] === 'a' ? -1 : 1 });
    });
    const tb = bakeStatic(train, (o) => /^DOOR_C/.test(o.name));
    train.add(tb.merged);
    // baked geometry is in world space: neutralise the parent transform for the merged group
    tb.merged.matrixAutoUpdate = false;
    tb.merged.matrix.copy(train.matrixWorld).invert();
    tr.train = train;
    tr.box0 = new THREE.Box3().setFromObject(train);
    tr.box = tr.box0.clone();
    // riders standing in the aisle of the middle cars (train-local; the train carries them along)
    const low = this.ctx.engine.quality === 'low';
    const key = this.station.key.charCodeAt(0) * 53 + (tr.side === 'S' ? 1 : 2) * 1000;
    const local = new THREE.Vector3();
    for (let k = 0; k < (low ? 3 : 7); k++) {
      const seed = key + k * 31;
      const ch = new Character(outfitFor(k % 4 === 3 ? 'tourist' : 'passenger', seed), seed);
      let carX = [-34.2, -11.4, 11.4][k % 3] + ((k * 7.3) % 9) - 4.5;
      const landing = -11.4 + tr.d * 2.0; // where an arriving player stands on this track
      if (Math.abs(carX - landing) < 2.2) carX += 4.5;
      local.set(carX, 0, ((k % 2) - 0.5) * 0.6);
      // world -> train local (the train may be rotated half a turn on the N track)
      train.worldToLocal(local.applyMatrix4(new THREE.Matrix4().makeTranslation(tr.stop.x, tr.stop.y + 1.13, tr.stop.z)));
      ch.position.copy(local);
      ch.rotation.y = (k % 2 ? 1 : -1) * Math.PI / 2;
      ch.activity = k % 3 === 1 ? 'phone' : 'hold';
      train.add(ch);
      this.riders.push({ c: ch, tr });
    }
  }

  /** Colliders exported by the Blender build (Blender X/Y -> three X/-Z). */
  private addColliders(j: ColliderJson) {
    for (const c of j.colliders) {
      // both PSD lines are handled by indexPlatform (segments with gaps at the doors) and constrain()
      // the stair / escalator group is walkable now (bandWalls below), not a block
      if (c.kind === 'walkable' || c.kind === 'ceiling' || c.name.startsWith('COL_PSD_') || c.name === 'COL_Props_Merged' || c.name === 'COL_StairEscalatorGroup') continue;
      if (c.shape === 'box' && c.min && c.max) {
        const [x0, y0] = c.min, [x1, y1] = c.max;
        this.collision.addPolygon([[x0, -y0], [x1, -y0], [x1, -y1], [x0, -y1]]);
      } else if (c.shape === 'cylinder' && c.center && c.radius) {
        const [cx, cy] = c.center;
        const r = c.radius, n = 10;
        const pts: Array<[number, number]> = [];
        for (let i = 0; i < n; i++) pts.push([cx + Math.cos((i / n) * 6.283) * r, -cy + Math.sin((i / n) * 6.283) * r]);
        this.collision.addPolygon(pts);
      }
    }
  }

  /**
   * Escalators: each gets its own copy of the step material and texture so the steps can run in
   * opposite directions (texture scroll); balustrades become walls, the bottom landings stay open.
   */
  private prepareEscalators(root: THREE.Object3D) {
    if (this.fallback) return;
    root.traverse((o) => {
      const m = /^SM_Escalator_(Up|Down)$/.exec(o.name);
      if (!m) return;
      o.traverse((c) => {
        const mesh = c as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((mt) => {
          const sm = mt as THREE.MeshStandardMaterial;
          if (!/Escalator_Step/.test(sm.name) || !sm.map) return mt;
          const own = sm.clone();
          own.userData = { ...own.userData, shared: false };
          own.map = sm.map.clone();
          own.map.userData = { ...own.map.userData, shared: false };
          own.map.rotation = Math.PI / 2; own.map.center.set(0.5, 0.5); own.map.needsUpdate = true;
          this.steps.push({ tex: own.map, dir: m[1] === 'Up' ? 1 : -1 });
          return own;
        });
        mesh.material = Array.isArray(mesh.material) ? mats : mats[0];
      });
    });
    // 顶部开口：合并站厅后，楼梯与下行扶梯也要能从厅里走下去（原来只开了上行扶梯一侧）
    bandWalls((ax, az, bx, bz) => this.collision.addSegment(ax, az, bx, bz), { bottomOpen: true, topOpen: !!this.mergedConcourse, outer: true });
    // the kit's stair ends at the concourse level at x 6: nothing to stand on beyond it down here
    // 合并站厅后，x>7.15 是厅里的地板，不能再拿这堵墙堵住楼梯口
    if (!this.mergedConcourse) this.collision.addSegment(STAIR_TOP_X, -0.62, STAIR_TOP_X, 0.62);
  }

  private indexPlatform(root: THREE.Object3D) {
    root.updateMatrixWorld(true);
    const hide: THREE.Object3D[] = [];
    const psdBoxes: Record<'N' | 'S', THREE.Box3[]> = { N: [], S: [] };
    root.traverse((o) => {
      if (/^(SPAWN|ANCHOR|TRAIN|PED|NPC)_/.test(o.name)) this.anchors.set(o.name, o);
      const m = /^PSD_([NS])_Door_(\d+)-(\d+)_([LR])$/.exec(o.name);
      if (m) this.psdBySide[m[1] as 'N' | 'S'].push({ obj: o, closedX: o.position.x, dir: m[4] === 'L' ? -1 : 1 });
      if (/^COL_/.test(o.name) && (o as THREE.Mesh).isMesh) {
        const ps = /^COL_PSD_([NS])/.exec(o.name);
        if (ps) psdBoxes[ps[1] as 'N' | 'S'].push(new THREE.Box3().setFromObject(o));
        else if (this.fallback && !/Walkable|Ceiling|Merged/.test(o.name)) this.collision.addMeshFootprint(o);
        hide.push(o);
      }
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        for (const mt of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.MeshStandardMaterial[]) {
          if (mt.map) mt.map.anisotropy = this.ctx.engine.maxAnisotropy;
        }
      }
    });
    for (const o of hide) o.visible = false;
    // each PSD line is a wall with gaps at the doors; constrain() keeps the gaps shut while the doors are
    for (const side of ['N', 'S'] as const) {
      const boxes = psdBoxes[side];
      if (!boxes.length) continue;
      const z = boxes.reduce((a, b) => a + (b.min.z + b.max.z) / 2, 0) / boxes.length;
      this.psdZBySide[side] = z;
      const pairs = new Map<string, number[]>();
      for (const d of this.psdBySide[side]) {
        const id = d.obj.name.replace(/_[LR]$/, '');
        (pairs.get(id) ?? pairs.set(id, []).get(id)!).push(d.obj.getWorldPosition(new THREE.Vector3()).x);
      }
      const gaps = [...pairs.values()]
        .map((xs) => {
          const c = xs.reduce((a, b) => a + b, 0) / xs.length;
          return [c - 0.95, c + 0.95] as [number, number];
        })
        .sort((a, b) => a[0] - b[0]);
      this.gapsBySide[side] = gaps;
      for (const box of boxes) {
        let x = box.min.x;
        for (const [g0, g1] of gaps) {
          if (g1 < box.min.x || g0 > box.max.x) continue;
          if (g0 > x) this.collision.addSegment(x, z, g0, z);
          x = Math.max(x, g1);
        }
        if (x < box.max.x) this.collision.addSegment(x, z, box.max.x, z);
      }
    }
  }

  private async swapSignage(root: THREE.Object3D) {
    const key = this.station.key;
    const byName = new Map<string, THREE.MeshStandardMaterial[]>();
    const swappable = new Set(SWAPS.map(([m]) => m));
    // materials come from the shared GLTF cache: clone the ones we retexture so other visits keep the authored maps
    const clones = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    const own = (m: THREE.MeshStandardMaterial) => {
      if (!swappable.has(m.name)) return m;
      let c = clones.get(m);
      if (!c) {
        c = m.clone();
        c.userData.shared = false; // this visit's own copy (the cached original stays shared)
        clones.set(m, c);
      }
      return c;
    };
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (Array.isArray(mesh.material)) mesh.material = (mesh.material as THREE.MeshStandardMaterial[]).map(own);
      else mesh.material = own(mesh.material as THREE.MeshStandardMaterial);
      for (const m of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.MeshStandardMaterial[]) {
        if (!byName.has(m.name)) byName.set(m.name, []);
        if (!byName.get(m.name)!.includes(m)) byName.get(m.name)!.push(m);
      }
    });
    await Promise.all(
      SWAPS.map(async ([mat, file]) => {
        const mats = byName.get(mat);
        if (!mats?.length) return;
        try {
          const tex = await this.ctx.assets.texture(SIGN + file(key) + '.png', { wrap: false, flipY: false });
          for (const m of mats) {
            const prev = m.map;
            if (prev) {
              tex.offset.copy(prev.offset);
              tex.repeat.copy(prev.repeat);
              tex.wrapS = prev.wrapS;
              tex.wrapT = prev.wrapT;
            }
            m.map = tex;
            if (m.emissiveMap) m.emissiveMap = tex;
            m.needsUpdate = true;
          }
        } catch {
          /* station texture missing: keep the authored one */
        }
      }),
    );
  }

  private async setupLights() {
    const s = this.scene;
    const { engine } = this.ctx;
    if (this.ground) {
      // open-air platform: same dusk sky / reflections as the street outside
      const env = await loadDuskEnv(engine.renderer).catch(() => null);
      this.sky = new Sky({ ...DUSK_SKY, fogNear: 300, fogFar: 1600 }, engine.preset.shadowMapSize);
      this.sky.addTo(s, engine.renderer, !env);
      if (env) {
        s.environment = env;
        s.environmentIntensity = DUSK.env.platform;
      }
      return;
    }
    s.background = new THREE.Color(0x101112);
    s.fog = new THREE.Fog(0x15171a, 45, 200);
    // 半球光从 0.85 降到 0.5：原来把柱子两侧都托平了，几乎看不出受光面
    s.add(new THREE.HemisphereLight(0xe8eef2, 0x4a4844, 0.5));
    const n = engine.quality === 'low' ? 4 : 8;
    for (let i = 0; i < n; i++) {
      const x = -60 + (120 / (n - 1)) * i;
      const l = new THREE.PointLight(0xf2f6f8, 30, 22, 1.6);
      l.position.set(x, 3.0, 0);
      s.add(l);
    }
    // environment for stainless steel / glass reflections, captured from the station at eye height
    const pmrem = new THREE.PMREMGenerator(engine.renderer);
    const probe = new THREE.Group();
    for (const k of [...s.children]) probe.add(k);
    s.add(probe);
    probe.position.y = -1.6;
    probe.updateMatrixWorld(true);
    this.envRT = pmrem.fromScene(s, 0.04, 0.1, 300);
    pmrem.dispose();
    probe.position.y = 0;
    for (const k of [...probe.children]) s.add(k);
    s.remove(probe);
    s.environment = this.envRT.texture;
    s.environmentIntensity = 0.85;
  }

  /**
   * Passengers on the platform: full characters waiting at the kit's PED_ anchors (or scattered when the
   * kit has none), a pair chatting, and a few walking up and down the platform.
   */
  private addPeople() {
    const r = rng(this.station.key.charCodeAt(0) * 977);
    const low = this.ctx.engine.quality === 'low';
    const key = this.station.key.charCodeAt(0) * 131;
    let n = 0;
    const person = (role: 'passenger' | 'tourist') => {
      const seed = key + ++n * 17;
      return new Character(outfitFor(role, seed), seed);
    };
    const stand = (x: number, z: number, yaw: number, activity: 'wait' | 'phone' | 'talk' | 'idle') => {
      const ch = person(r() < 0.25 ? 'tourist' : 'passenger');
      ch.position.set(x, 0, z);
      ch.rotation.y = yaw;
      ch.activity = activity;
      this.collision.addBox(x, z, 0.5, 0.5);
      this.passengers.push({ c: ch, dir: 0 });
      this.scene.add(ch);
    };
    const peds = [...this.anchors.entries()].filter(([k]) => k.startsWith('PED_')).map(([, o]) => o);
    const q = new THREE.Quaternion(), f = new THREE.Vector3();
    for (const [i, o] of peds.entries()) {
      if (low && i % 2) continue;
      const w = o.getWorldPosition(new THREE.Vector3());
      f.set(0, 0, -1).applyQuaternion(o.getWorldQuaternion(q));
      stand(w.x, w.z, Math.atan2(-f.x, -f.z), r() < 0.4 ? 'phone' : 'wait');
    }
    if (!peds.length) {
      for (let i = 0; i < (low ? 5 : 9); i++) {
        const side = r() < 0.5 ? -1 : 1;
        let x = (r() - 0.5) * 110;
        if (Math.abs(x) < 16) x += Math.sign(x || 1) * 18;
        stand(x, side * (3.2 + r() * 1.2), side > 0 ? Math.PI + (r() - 0.5) * 0.8 : (r() - 0.5) * 0.8, r() < 0.4 ? 'phone' : 'wait');
      }
    }
    // two friends chatting, facing each other
    const cx = -26 + r() * 6, cz = -1.8;
    stand(cx - 0.45, cz, -Math.PI / 2, 'talk');
    stand(cx + 0.45, cz, Math.PI / 2, 'talk');
    // walkers on the open floor either side of the stair / escalator group (|x| > 10), clear of the
    // centre-line benches and the passengers waiting at the doors (|z| 2.4)
    for (let i = 0; i < (low ? 2 : 3); i++) {
      const ch = person('passenger');
      const dir = r() < 0.5 ? -1 : 1;
      const east = i % 2 === 0;
      ch.position.set((east ? 1 : -1) * (12 + r() * 40), 0, (r() < 0.5 ? -1 : 1) * 2.4);
      ch.rotation.y = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
      ch.activity = 'walk';
      ch.speed = 1.1 + r() * 0.3;
      this.passengers.push({ c: ch, dir, x0: east ? 11 : -58, x1: east ? 58 : -11 });
      this.scene.add(ch);
    }
  }

  private async addNpcs() {
    const defs = (await this.ctx.api.npcs(this.station.key)).filter((d) => d.scene === 'platform');
    for (const d of defs) {
      const a = d.anchor ? this.anchors.get(d.anchor) : null;
      const pos = a ? a.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(d.x, 0, -d.y);
      const fig = new NpcFigure(d);
      fig.position.set(pos.x, 0, pos.z);
      fig.rotation.y = Math.PI / 2;
      this.scene.add(fig);
      this.npcs.push(fig);
      this.collision.addBox(pos.x, pos.z, 0.6, 0.6);
      this.addTalk(d, fig);
    }
  }

  private addTalk(d: NpcDef, fig: NpcFigure) {
    if (!d.dialog) return;
    const { ui, nav } = this.ctx;
    this.items.push({
      id: 'npc-' + d.id,
      kind: 'talk',
      position: fig.position,
      radius: 2.6,
      label: () => `${t('talk')} · ${L(d.name)}`,
      onActivate: () =>
        openDialog(ui, d, (a) => {
          if (a === 'open_exit_board') this.openExits();
          else if (a === 'open_line_map') nav.openLineMap(true);
          else if (a === 'open_passport') nav.openPassport();
        }),
    });
  }

  private openExits() {
    const { ui, nav } = this.ctx;
    openExitBoard(ui, {
      station: this.station,
      decide: async (ref) => {
        const r = await nav.tryExit(this.station.key, ref);
        if (r.open) this.exitUntil = performance.now() + 4000;
        return r;
      },
    });
  }

  private addInteractions() {
    const { nav } = this.ctx;
    const pos = (name: string, fb: THREE.Vector3) => this.anchors.get(name)?.getWorldPosition(new THREE.Vector3()) ?? fb;
    const exitPos = pos('ANCHOR_ExitBoard', new THREE.Vector3(-9, 0, 0));
    const eb = new Beacon('exit', 2.5);
    eb.position.copy(exitPos);
    this.scene.add(eb);
    this.beacons.push(eb);
    this.items.push({
      id: 'exit-board',
      kind: 'exit',
      position: exitPos,
      radius: 3.5,
      needsFacing: false,
      label: () => `${t('chooseExit')} · ${t('exitsTitle')}`,
      onActivate: () => this.openExits(),
    });
    for (const tr of this.tracks) {
      const bp = pos(`ANCHOR_Board_${tr.side}`, new THREE.Vector3(tr.d * 20, 0, tr.d * 5));
      const b = new Beacon('board', 2.4);
      b.position.copy(bp);
      this.scene.add(b);
      this.beacons.push(b);
      // the beacon shows when the next train comes; activating it still opens the line map (ride anywhere)
      this.items.push({
        id: `board-${tr.side}`,
        kind: 'board',
        position: bp,
        radius: 3,
        label: () => `${t('board')} · ${t('towards')} ${L(tr.term.name)} · ${this.status(tr)}`,
        onActivate: () => nav.openLineMap(true),
      });
    }
  }

  enter() {
    const { player, ui, engine, interactor, input } = this.ctx;
    this.live = true;
    player.collision = this.collision;
    player.bounds = null;
    player.opts.eyeHeight = 1.6;
    player.heightAt = (x, z) => {
      if (this.fallback) return 0;
      const b = bandAt(x, z);
      if (b) return b.y(x);
      if (this.mergedConcourse && x > 7.15) return RISE + 0.05;
      return this.tracks.some((tr) => tr.aboard) ? 0.05 : 0; // train floors sit 5 cm above the platform
    };
    for (const it of this.items) interactor.add(it);
    const p = this.params;
    const prim = this.primary();
    const other = this.tracks.find((tr) => tr !== prim);
    if (p.arrival === 'train' && prim?.train) {
      prim.aboard = true;
      prim.hold = true;
      prim.train.visible = true;
      if (p.handoff && p.handoff.remaining > 0.05) {
        // handed over by the ride while braking into the station: keep the speed, stop on the mark
        const rem = p.handoff.remaining;
        prim.state = 'arriving';
        prim.t = 0;
        prim.x = this.arrivalDir(prim) * -rem;
        prim.v = p.handoff.v;
        prim.brake = Math.max(0.3, (prim.v * prim.v) / (2 * rem));
        prim.eta = prim.v / prim.brake;
        this.moveTrain(prim);
        this.placeAboard(prim, p.handoff.pose, this.arrivalDir(prim));
        if (p.handoff.jump) this.jumpNext();
      } else {
        // already standing with the doors open (deep link, Continue, a ride that stopped before the handoff)
        prim.state = 'standing';
        prim.t = 0;
        prim.opened = true;
        prim.doorOpen = prim.doorTarget = 1;
        if (p.handoff) this.placeAboard(prim, p.handoff.pose, this.arrivalDir(prim));
        else this.placeAtSpawn(prim);
        chime('arrive');
        this.onDoorsOpen(prim);
        if (p.handoff?.jump) this.jumpNext();
      }
      if (other) this.schedule(other, OTHER_ETA);
    } else if (p.escalator) {
      // riding down from the concourse: same place on the escalator, same view
      const e = p.escalator;
      player.teleport(e.x, e.z, e.yaw, e.pitch);
      if (prim) this.schedule(prim, FIRST_ETA);
      if (other) this.schedule(other, SECOND_ETA);
      this.etaTimer = window.setTimeout(() => this.announceEtas(), 4000);
    } else {
      const sp = this.anchors.get('ANCHOR_Escalator') ?? this.anchors.get('ANCHOR_ExitBoard');
      if (sp) {
        const w = sp.getWorldPosition(new THREE.Vector3());
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(sp.getWorldQuaternion(new THREE.Quaternion()));
        player.teleport(w.x, w.z, Math.atan2(-dir.x, -dir.z), -0.03);
      } else player.teleport(0, 0, Math.PI / 2, 0);
      if (prim) this.schedule(prim, FIRST_ETA);
      if (other) this.schedule(other, SECOND_ETA);
      this.etaTimer = window.setTimeout(() => this.announceEtas(), 1500);
      this.hintTimer = window.setTimeout(() => this.hint(), 3800);
    }
    ui.showHud(true, 'walk');
    ui.setLocation(this.station.name, { zh: `${this.station.name.zh}站 · 站台`, en: `${this.station.name.en} · Platform` });
    engine.setGrade(this.ground ? DUSK.grade : { saturation: 1.04, contrast: 1.08, vignette: 0.18, tint: [0.99, 1.0, 1.01] });
    // underground keeps its original look (Neutral, exposure 1.05, no bloom)
    // open-air platform: dusk tone mapping but no bloom (the canopy light tubes would flare)
    engine.setLook(this.ground ? { ...DUSK_LOOK, bloom: null } : { ...DEFAULT_LOOK, exposure: 1.05 });
    this.hum = rollingHum();
    this.buildOverlay();
    this.offLang = i18n.on('change', () => this.buildOverlay());
    this.guide = new Guide({
      ui,
      scene: this.scene,
      player,
      input,
      grid: this.fallback ? null : this.grid,
      floorY: (x, z) => (bandAt(x, z) ? null : this.tracks.some((tr) => tr.aboard) ? 0.05 : 0),
      arrows: { size: 0.9, step: 2.4, count: 18 },
    });
    this.guideKey = '';
    this.syncGuide();
    this.offKey = input.on('key', (code: string) => {
      if (code === 'KeyN' && !ui.modalOpen) this.jumpNext();
    });
    if (this.fallback) console.warn('[gzl1] platform glb missing, using fallback geometry');
  }

  /**
   * Near the stair / escalators: load the concourse in the background; once the player is high up on a
   * flight (inside the ceiling void), hand over to it, same place and view. If the concourse is not
   * ready yet the top landing is closed off and the rider waits there.
   */
  private climb(band: ReturnType<typeof bandAt>) {
    if (this.mergedConcourse) return;
    const p = this.ctx.player.position;
    if (!this.concourse && !this.fallback && p.x > -22 && p.x < 8 && Math.abs(p.z) < 7) {
      this.concourse = this.ctx.nav.prepare('concourse', { station: this.station.key, arrival: 'escalator', direction: this.side === 'N' ? -1 : 1 });
    }
    const c = this.concourse;
    // only going up: the up escalator or the stair (never the down escalator), and not while an exit is under way
    if (!band || band.dir === -1 || p.x < HANDOVER_UP_X || this.handingOff || !c || this.ctx.ui.modalOpen || performance.now() < this.exitUntil) return;
    const pl = this.ctx.player;
    if (c.state === 'failed' || c.state === 'discarded') {
      // the background load failed: the normal (loading screen) way up still gets the rider there
      if (performance.now() < this.retryAt) return;
      this.handingOff = true;
      const params = { station: this.station.key, arrival: 'escalator' as const, direction: this.side === 'N' ? (-1 as const) : (1 as const) };
      this.ctx.nav.concourse({ ...params, escalator: { x: pl.position.x, z: pl.position.z, yaw: pl.yaw, pitch: pl.pitch } }).then((ok) => {
        if (ok || !this.live) return;
        this.handingOff = false;
        this.retryAt = performance.now() + 6000;
        this.concourse = this.ctx.nav.prepare('concourse', params);
      });
      return;
    }
    if (c.state !== 'ready') return;
    this.handingOff = true;
    this.ctx.nav
      .handoff(c, {
        blink: true,
        before: () => {
          c.params.escalator = { x: pl.position.x, z: pl.position.z, yaw: pl.yaw, pitch: pl.pitch };
        },
      })
      .then((ok) => {
        if (!ok) this.handingOff = false;
      });
  }

  // ------------------------------------------------------------------ guidance (item 5)
  /**
   * Goals for the guide: up the escalator to the way out, or to a train door in either direction.
   * Aboard a train that is about to leave there is nothing to walk to: a text-only line instead.
   */
  private syncGuide() {
    const g = this.guide;
    if (!g || this.concourseZone) return;
    const aboard = this.tracks.find((tr) => tr.aboard);
    const stayOn = !!aboard && !aboard.hold; // boarded to ride (or N pressed): the train is leaving
    const key = `${aboard?.side ?? '-'}|${stayOn}|${this.tracks.length}`;
    if (key === this.guideKey) return;
    this.guideKey = key;
    const tr = (zh: string, en: string) => (i18n.lang === 'zh' ? zh : en);
    const nKey = () => (this.ctx.input.isTouch ? tr('点“跳到下一站”', 'tap "Next station"') : tr('按 N', 'press N'));
    if (stayOn) {
      const t0 = aboard!;
      g.setGoals([
        {
          id: 'riding',
          text: () =>
            t0.next
              ? tr(`已上车 · 开往${t0.term.name.zh}方向，下一站 ${t0.next.name.zh}`, `On board towards ${t0.term.name.en} · next stop ${t0.next.name.en}`)
              : tr('已上车', 'On board'),
        },
      ]);
      return;
    }
    const exit: GuideGoal = {
      id: 'exit',
      text: () => {
        const a = this.tracks.find((o) => o.aboard);
        if (a?.next) return tr(`出站：走出车门，乘扶梯上站厅 · 或${nKey()}去 ${a.next.name.zh}`, `Way out: step off, then up the escalator · or ${nKey()} for ${a.next.name.en}`);
        return tr('出站：乘扶梯上到站厅', 'Way out: up the escalator to the concourse');
      },
      at: () => ({ x: ESC.x0 - 0.7, z: 1.45 }),
      near: 1.2,
      arrived: () => tr('站上扶梯，上到站厅出站', 'Step onto the escalator up to the concourse'),
    };
    const boards: GuideGoal[] = this.tracks.map((t1) => ({
      id: 'board-' + t1.side,
      text: () => {
        const towards = tr(`开往${t1.term.name.zh}方向`, `Towards ${t1.term.name.en}`);
        const open = t1.state === 'standing' && t1.doorOpen > 0.6;
        return open ? tr(`乘车：${towards}列车已到，走进车门上车`, `${towards}: the train is in, step through the doors`) : tr(`乘车：${towards} · ${this.status(t1)}`, `${towards} · ${this.status(t1)}`);
      },
      at: () => this.doorTarget(t1),
      near: 1.4,
      arrived: () => {
        const towards = tr(`开往${t1.term.name.zh}方向`, `towards ${t1.term.name.en}`);
        const open = t1.state === 'standing' && t1.doorOpen > 0.6;
        return open ? tr(`车门已开，走进车厢上车（${towards}）`, `Doors open: step in (${towards})`) : tr(`在屏蔽门前候车 · ${towards} ${this.status(t1)}`, `Wait at the doors · ${towards} ${this.status(t1)}`);
      },
    }));
    // got off a train: the way out first; came down the escalator: the trains in the travel direction first
    const outFirst = !!aboard || this.params.arrival === 'train' || this.hintShown;
    g.setGoals(outFirst ? [exit, ...boards] : [...boards, exit], outFirst ? 'exit' : 'board-' + this.side);
  }

  /** the platform side of the PSD door nearest the player on this track */
  private doorTarget(tr: Track) {
    const z = this.psdZBySide[tr.side], gaps = this.gapsBySide[tr.side];
    if (z === null || !gaps.length) return null;
    const s = tr.side === 'S' ? 1 : -1;
    const px = this.ctx.player.position.x;
    let best = gaps[0], bd = Infinity;
    for (const g of gaps) {
      const c = (g[0] + g[1]) / 2, d = Math.abs(c - px);
      // not the doors right by the stair / escalator group (it shades the view of the train)
      if (d < bd && (c < ESC.x0 - 2 || c > ESC.x1 + 1)) (bd = d), (best = g);
    }
    return { x: (best[0] + best[1]) / 2, z: z - s * 0.8 };
  }

  /** Kit spawn: 1 m inside the door of car 3 on the S train; mirrored across the platform for the N train. */
  private placeAtSpawn(tr: Track) {
    const { player } = this.ctx;
    const sp = this.anchors.get('SPAWN_TrainDoor_S');
    if (!sp) {
      player.teleport(-11.4, tr.stop.z - tr.d * 0.55, tr.d > 0 ? 0 : Math.PI, -0.03);
      return;
    }
    const w = sp.getWorldPosition(new THREE.Vector3());
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(sp.getWorldQuaternion(new THREE.Quaternion()));
    let yaw = Math.atan2(-dir.x, -dir.z);
    if (tr.side === 'N') {
      w.z = -w.z;
      yaw += Math.PI;
    }
    player.teleport(w.x, w.z, yaw, -0.03);
  }

  /** Running direction of the train the player arrives on (opposite to the track at a terminus). */
  private arrivalDir(tr: Track): 1 | -1 {
    return (this.params.direction ?? tr.d) === tr.d ? tr.d : (-tr.d as 1 | -1);
  }

  /**
   * Car-local pose (see TrainPose: u along travel, w to the left) -> world, in the car that holds the kit's
   * door spawn. a = running direction along X, so left of travel is -a*Z: a move or a half turn, never a
   * mirror. (Arriving on the track's own direction the platform is on the left; at a reversed terminus it
   * is on the right, and the ride drew it there.)
   */
  private placeAboard(tr: Track, pose: TrainPose, a: 1 | -1 = tr.d) {
    const sx = this.anchors.get('SPAWN_TrainDoor_S')?.getWorldPosition(new THREE.Vector3()).x ?? -11.4;
    const car = tr.cars.reduce((p, c) => (Math.abs(c - sx) < Math.abs(p - sx) ? c : p), tr.cars[0] ?? sx);
    const x = car + tr.x + a * pose.u;
    const z = tr.stop.z - a * clamp(pose.w, -1.15, 1.15);
    const fx = a * pose.fx, fz = -a * pose.fw;
    this.ctx.player.teleport(x, z, Math.atan2(-fx, -fz), pose.pitch);
  }

  /** World -> car-local pose (departing trains run in the track direction d), relative to the nearest car centre. */
  private poseIn(tr: Track): TrainPose {
    const { player } = this.ctx;
    const p = player.position;
    const car = tr.cars.map((c) => c + tr.x).reduce((a, b) => (Math.abs(b - p.x) < Math.abs(a - p.x) ? b : a), tr.x - 11.4);
    const f = player.forward();
    return { u: tr.d * (p.x - car), w: tr.d * (tr.stop.z - p.z), fx: tr.d * f.x, fw: -tr.d * f.z, pitch: player.pitch };
  }

  private schedule(tr: Track, eta: number) {
    tr.state = 'away';
    tr.t = 0;
    tr.eta = eta;
    tr.x = tr.from * APPROACH;
    tr.v = 0;
    tr.opened = false;
    tr.doorOpen = tr.doorTarget = 0;
    tr.aboard = tr.hold = tr.jump = false;
    tr.offT = -1;
    if (tr.train) {
      tr.train.visible = false;
      this.moveTrain(tr);
    }
  }

  private moveTrain(tr: Track) {
    if (!tr.train || !tr.box || !tr.box0) return;
    tr.train.position.x = tr.stop.x + tr.x;
    tr.box.copy(tr.box0).translate(new THREE.Vector3(tr.x, 0, 0));
  }

  update(dt: number, time: number) {
    const { player, engine, ui } = this.ctx;
    // trains first, so the player riding one is carried before the camera is placed this frame
    let carry = 0, hum = 0;
    for (const tr of this.tracks) {
      const dx = this.stepTrack(tr, dt);
      if (tr.aboard) {
        carry += dx;
        hum = Math.max(hum, tr.v / VMAX);
      } else if (tr.state === 'arriving' || tr.state === 'departing') hum = Math.max(hum, (0.45 * tr.v) / VMAX);
    }
    if (carry) player.position.x += carry;
    if (this.rideCar) {
      const rc = this.rideCar, tr = rc.tr, dir = tr.side === 'N' ? -1 : 1;
      rc.obj.position.set(tr.stop.x + tr.x + dir * -11.4, tr.stop.y, tr.stop.z);
    }
    // escalators carry whoever stands on them
    const band = this.fallback ? null : bandAt(player.position.x, player.position.z);
    if (band?.dir) player.position.x += band.dir * ESC_SPEED * dt;
    player.posture = band?.dir ? 'ride' : 'stand';
    for (const s of this.steps) s.tex.offset.y += s.dir * ESC_SPEED * dt * 2.5;
    player.update(dt);
    this.climb(band);
    if (this.mergedConcourse && player.position.x > 7.35 && !this.concourseZone) {
      this.concourseZone = true;
      engine.setExposure(0.84);
      ui.setLocation(this.station.name, { zh: '站厅', en: 'Concourse' });
      this.guide?.setGoals([
        { id: 'exit', text: () => '出站：经闸机前往出口', at: () => ({ x: 55, z: 0 }), near: 3 },
        { id: 'back', text: () => '返回下行扶梯 · 站台', at: () => ({ x: 0.5, z: 1.45 }), near: 2 },
      ]);
    } else if (!this.mergedConcourse || player.position.x < 7.2) this.concourseZone = false;
    this.guideT += dt;
    if (this.guideT > 0.5) {
      this.guideT = 0;
      this.syncGuide();
    }
    this.guide?.update(dt);
    if (this.mergedConcourse) for (const m of this.mergedFloor) m.visible = player.position.y > RISE - 0.42;
    this.constrain();
    for (const tr of this.tracks) {
      for (const d of tr.psd) d.obj.position.x = d.closedX + d.dir * 0.98 * tr.doorOpen;
      for (const d of tr.doors) d.obj.position.x = d.closedX + d.dir * 0.68 * tr.doorOpen;
    }
    const cam = engine.camera.position;
    for (const b of this.beacons) b.update(time, cam);
    for (const n of this.npcs) n.update(time, n.position.distanceTo(player.position) < 5 ? player.position : undefined);
    for (const p of this.passengers) {
      if (p.dir) {
        p.c.position.x += p.dir * p.c.speed * dt;
        const lo = p.x0 ?? -58, hi = p.x1 ?? 58;
        if (p.c.position.x < lo || p.c.position.x > hi) {
          p.dir = -p.dir;
          p.c.position.x = Math.min(hi, Math.max(lo, p.c.position.x));
          p.c.rotation.y = p.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        }
      }
      // animate only what is near enough to see the motion
      if (Math.abs(p.c.position.x - player.position.x) < 45) p.c.update(dt);
      else p.c.ensurePosed();
    }
    for (const r of this.riders) {
      if (r.tr.train?.visible) r.c.update(dt);
      else r.c.ensurePosed();
    }
    this.sky?.follow(player.position);
    this.hum?.set(hum, !this.ground);
    this.updatePis();
  }

  /** Advance one track's train; returns how far it moved along X this frame. */
  private stepTrack(tr: Track, dt: number): number {
    tr.t += dt;
    tr.doorOpen = damp(tr.doorOpen, tr.doorTarget, 3.2, dt);
    if (!tr.train) return 0;
    const x0 = tr.x;
    switch (tr.state) {
      case 'away':
        tr.eta -= dt;
        if (tr.eta <= APPROACH_TIME) {
          tr.state = 'arriving';
          tr.t = 0;
          tr.x = tr.from * APPROACH;
          tr.v = APPROACH_V;
          tr.brake = (APPROACH_V * APPROACH_V) / (2 * APPROACH);
          tr.train.visible = true;
          if (!this.tracks.some((o) => o.aboard)) {
            announce(`开往${tr.term.name.zh}方向的列车即将进站，请注意安全，先下后上。`, `The train towards ${tr.term.name.en} is now arriving.`);
          }
        }
        break;
      case 'arriving': {
        const rem = Math.abs(tr.x);
        tr.v = Math.sqrt(Math.max(0, 2 * tr.brake * rem));
        tr.eta = tr.v / tr.brake;
        const step = Math.min(rem, Math.max(tr.v, 0.3) * dt);
        tr.x -= Math.sign(tr.x) * step;
        if (Math.abs(tr.x) < 0.02) {
          tr.x = 0;
          tr.v = 0;
          tr.eta = 0;
          tr.state = 'standing';
          tr.t = 0;
          tr.opened = false;
          chime('arrive');
        }
        break;
      }
      case 'standing':
        if (!tr.opened && tr.jump) {
          this.closeDoors(tr); // N pressed while braking in: go straight on
          break;
        }
        if (!tr.opened && tr.t > 0.9) {
          tr.opened = true;
          tr.doorTarget = 1;
          this.onDoorsOpen(tr);
        }
        if (tr.opened && tr.doorTarget === 1) {
          if (tr.jump) this.closeDoors(tr);
          else if (tr.aboard && tr.hold) {
            /* waits for the player: step off, or N */
          } else if (tr.aboard) {
            if (tr.t - tr.boardedT > BOARD_CLOSE) this.closeDoors(tr);
          } else if (tr.offT >= 0) {
            if (tr.t - tr.offT > LEAVE_CLOSE) this.closeDoors(tr);
          } else if (tr.t > DWELL) this.closeDoors(tr);
        }
        break;
      case 'closing':
        if (tr.t > 3.2) {
          tr.state = 'departing';
          tr.t = 0;
          tr.v = 0;
        }
        break;
      case 'departing':
        // with the player aboard and no handover yet (panel open, ride still loading): brake to a halt in the
        // tunnel rather than run on into nothing; the ride picks up from whatever speed is left
        if (tr.aboard && Math.abs(tr.x) >= HANDOFF_DIST) tr.v = Math.max(0, tr.v - BRAKE * dt);
        else tr.v = Math.min(VMAX, tr.v + ACCEL * dt);
        tr.x += tr.d * tr.v * dt;
        if (tr.aboard) {
          if (Math.abs(tr.x) >= HANDOFF_DIST) this.departAboard(tr);
        } else if (Math.abs(tr.x) > GONE) {
          this.schedule(tr, HEADWAY);
          if (this.live && !this.tracks.some((o) => o.aboard)) this.announceEtas([tr]);
        }
        break;
    }
    if (tr.x !== x0) this.moveTrain(tr);
    return tr.x - x0;
  }

  private closeDoors(tr: Track) {
    tr.state = 'closing';
    tr.t = 0;
    tr.doorTarget = 0;
    chime('close');
  }

  private onDoorsOpen(tr: Track) {
    const { ui, input } = this.ctx;
    if (!tr.aboard || !tr.hold) return;
    // arrived on this train: get off here, or carry on to the next station
    const nx = tr.next;
    const zh = nx ? `车门已打开：走出车门即可下车出站，或${input.isTouch ? '点击“跳到下一站”' : '按 N 键'}前往下一站 ${nx.name.zh}` : t('doorsOpen');
    const en = nx ? `Doors open. Step off to leave the train, or ${input.isTouch ? 'tap "Next station"' : 'press N'} to ride on to ${nx.name.en}.` : t('doorsOpen');
    ui.toast(i18n.lang === 'zh' ? zh : en, 'info', 7000);
    this.prepareRide(tr);
  }

  private prepareRide(tr: Track) {
    if (tr.ride || !tr.next) return;
    tr.ride = this.ctx.nav.prepare('ride', { from: this.station.key, to: tr.next.key, direction: tr.d });
  }

  private attachRideCar(tr: Track) {
    const carried = takeCar();
    if (!carried) return;
    const dir = tr.side === 'N' ? -1 : 1;
    carried.rotation.y = dir < 0 ? Math.PI : 0;
    carried.position.set(tr.stop.x + tr.x + dir * -11.4, tr.stop.y, tr.stop.z);
    this.scene.add(carried);
    if (tr.train) tr.train.visible = false;      // 外壳让位给真实车厢，避免双层几何打架
    this.rideCar = { obj: carried, tr };
  }

  private detachRideCar() {
    if (!this.rideCar) return;
    const { obj, tr } = this.rideCar;
    obj.removeFromParent();
    if (tr.train) tr.train.visible = true;
    this.rideCar = null;
  }

  private board(tr: Track) {
    tr.aboard = true;
    this.attachRideCar(tr);
    tr.offT = -1;
    if (tr.state === 'standing' || tr.state === 'closing') {
      tr.boardedT = tr.t;
      if (!tr.hold) this.ctx.ui.toast(t('boarded'), 'info', 3500);
    }
    this.prepareRide(tr);
  }

  private stepOff(tr: Track) {
    tr.aboard = false;
    this.detachRideCar();
    tr.hold = false;
    tr.jump = false;
    tr.offT = tr.t;
    this.ctx.nav.discard(tr.ride);
    tr.ride = null;
    if (!this.hintShown) this.hintTimer = window.setTimeout(() => this.hint(), 1500);
  }

  private hint() {
    if (this.hintShown || !this.live) return;
    this.hintShown = true;
    this.ctx.ui.toast(t('findExit'), 'info', 5000);
  }

  /** N: while on a train at the platform, close the doors and go on to the next station. */
  private jumpNext() {
    const tr = this.tracks.find((o) => o.aboard);
    if (!tr || !tr.next) return;
    tr.jump = true;
    tr.hold = false;
    this.prepareRide(tr);
    if (tr.state === 'standing' && tr.opened && tr.doorTarget === 1) this.closeDoors(tr);
  }

  /** The train is in the tunnel with the player aboard: swap to the ride, carrying pose and speed. */
  private departAboard(tr: Track) {
    if (this.handingOff || this.ctx.ui.modalOpen || performance.now() < this.retryAt) return;
    const { nav } = this.ctx;
    if (!tr.ride) this.prepareRide(tr);
    const r = tr.ride;
    if (!r || !tr.next) return;
    if (r.state === 'failed' || r.state === 'discarded') {
      // background load failed: the normal (loading screen) ride still gets the player there, mid-run
      this.handingOff = true;
      const next = tr.next;
      nav.ride({ from: this.station.key, to: next.key, direction: tr.d, handoff: { pose: this.poseIn(tr), travelled: Math.abs(tr.x), v: tr.v, jump: tr.jump } }).then((ok) => {
        if (ok || !this.live) return;
        this.handingOff = false;
        this.retryAt = performance.now() + 6000; // not every frame: each failed attempt flashes the loading screen
        tr.ride = nav.prepare('ride', { from: this.station.key, to: next.key, direction: tr.d }); // try again
      });
      return;
    }
    if (r.state !== 'ready') return; // keep running into the tunnel until it is
    this.handingOff = true;
    nav
      .handoff(r, {
        blink: false,
        before: () => {
          r.params.handoff = { pose: this.poseIn(tr), travelled: Math.abs(tr.x), v: tr.v, jump: tr.jump };
        },
      })
      .then((ok) => {
        if (!ok) this.handingOff = false;
      });
  }

  /**
   * Inside a train: stay in the car body (through the door gaps only while the train stands with its
   * doors open). On the platform: a PSD line is solid unless its train stands there with doors open.
   */
  private constrain() {
    const p = this.ctx.player.position;
    for (const side of ['N', 'S'] as const) {
      const psdZ = this.psdZBySide[side];
      if (psdZ === null) continue;
      const s = side === 'S' ? 1 : -1;
      const tr = this.tracks.find((o) => o.side === side);
      const beyond = (p.z - psdZ) * s > 0;
      const atStop = !!tr && tr.state !== 'away' && Math.abs(tr.x) < 0.01;
      const inTrain = !!tr?.train && !!tr.box && (tr.aboard || ((tr.state === 'standing' || tr.state === 'closing') && atStop));
      if (beyond) {
        if (tr && inTrain) {
          const b = tr.box!;
          p.x = clamp(p.x, b.min.x + 0.5, b.max.x - 0.5);
          if ((p.z - tr.stop.z) * s > 1.2) p.z = tr.stop.z + s * 1.2;
          const inGap = atStop && tr.doorOpen > 0.6 && tr.gaps.some(([a, b2]) => p.x > a + 0.25 && p.x < b2 - 0.25);
          if (!inGap && (tr.stop.z - p.z) * s > 1.2) {
            // doors shut on someone in the doorway: on board they go in, otherwise back onto the platform
            if (tr.aboard) p.z = tr.stop.z - s * 1.2;
            else p.z = psdZ - s * 0.3;
          }
          if (!tr.aboard && (tr.stop.z - p.z) * s < 1.25) this.board(tr);
        } else p.z = psdZ - s * 0.3;
      } else {
        // back on the platform side of the PSD line = off the train (the doorway between them is the hysteresis)
        if (tr?.aboard) this.stepOff(tr);
        const open = !!tr && atStop && tr.doorOpen >= 0.6 && (tr.state === 'standing' || tr.state === 'closing');
        if (!open) {
          const lim = psdZ - s * 0.3;
          if ((p.z - lim) * s > 0) p.z = lim;
        }
      }
    }
  }

  /** Short status for the PIS rows and the boarding beacons. */
  private status(tr: Track): string {
    switch (tr.state) {
      case 'away':
        return clock(tr.eta);
      case 'arriving':
        return `${t('trainArriving')} ${clock(tr.eta)}`;
      case 'standing':
        return tr.aboard && tr.next ? `${t('jumpNext')} · ${L(tr.next.name)}` : t('trainAtPlatform');
      case 'closing':
        return t('doorsClosing');
      default:
        return t('trainLeaving');
    }
  }

  private announceEtas(only?: Track[]) {
    const list = (only ?? this.tracks).filter((tr) => tr.state === 'away' && Number.isFinite(tr.eta)).sort((a, b) => a.eta - b.eta);
    if (!list.length) return;
    const mins = (tr: Track) => Math.max(1, Math.round(tr.eta / 60));
    announce(
      list.map((tr) => `开往${tr.term.name.zh}方向的列车还有${mins(tr)}分钟到站`).join('；') + '。',
      list.map((tr) => `The train towards ${tr.term.name.en} will arrive in ${mins(tr)} minute${mins(tr) > 1 ? 's' : ''}.`).join(' '),
    );
  }

  private buildOverlay() {
    const { ui } = this.ctx;
    if (!this.layer) this.layer = ui.layer('platform-layer');
    clear(this.layer);
    if (!this.tracks.length) return;
    this.pisEl = h('div.pis.pis-platform');
    this.jumpBtn = h(
      'button.btn.primary.platform-jump',
      {
        type: 'button',
        onclick: (e: Event) => {
          e.stopPropagation();
          this.jumpNext();
        },
      },
      t('jumpNext'),
    );
    this.layer.append(this.pisEl, this.jumpBtn);
    this.pisKey = '';
    this.updatePis();
  }

  private updatePis() {
    if (!this.pisEl) return;
    const rows = this.tracks.map((tr) => [`${t('towards')} ${L(tr.term.name)}`, this.status(tr)]);
    const aboard = this.tracks.find((tr) => tr.aboard);
    const canJump = !!aboard?.next && (aboard.state === 'standing' || aboard.state === 'arriving') && !aboard.jump;
    const key = rows.map((r) => r.join('|')).join('/') + i18n.lang + canJump;
    if (key === this.pisKey) return;
    this.pisKey = key;
    clear(this.pisEl);
    this.pisEl.append(
      h('div.pis-next', h('span.lbl', t('nextTrains')), h('span.name', L(this.station.name)), h('span.name-en', i18n.lang === 'zh' ? this.station.name.en : this.station.name.zh)),
      h('div.pis-rows', ...rows.map(([a, b]) => h('div.pis-led', h('span', a), h('span.eta', b)))),
    );
    if (this.jumpBtn) this.jumpBtn.style.display = canJump ? '' : 'none';
  }

  leave() {
    this.live = false;
    clearTimeout(this.hintTimer);
    clearTimeout(this.etaTimer);
    this.offKey?.();
    this.offKey = null;
    this.offLang?.();
    this.offLang = null;
    this.layer?.remove();
    this.layer = null;
    this.pisEl = this.jumpBtn = null;
    this.guide?.dispose();
    this.guide = null;
    this.hum?.stop();
    this.hum = null;
    // the ride announces for itself; anything queued here would talk over it
    stopAnnouncements();
    this.ctx.engine.setLook(DEFAULT_LOOK);
    this.ctx.player.collision = null;
    this.ctx.player.heightAt = () => 0;
    this.ctx.player.posture = 'stand';
  }

  dispose() {
    clearTimeout(this.hintTimer);
    clearTimeout(this.etaTimer);
    for (const tr of this.tracks) this.ctx.nav.discard(tr.ride); // no-op for the one that was handed over
    this.ctx.nav.discard(this.concourse);
    for (const s of this.steps) s.tex.dispose();
    this.hum?.stop();
    for (const b of this.beacons) b.dispose();
    for (const n of this.npcs) n.dispose();
    for (const p of this.passengers) p.c.dispose();
    for (const r of this.riders) r.c.dispose();
    this.envRT?.dispose();
    this.sky?.dispose();
    disposeObject(this.scene);
    this.scene.clear();
  }
}

/** Car centres along X from the door gaps of a PSD line (5 doors per car). */
function carCentres(gaps: Array<[number, number]>): number[] {
  const doors = gaps.map(([a, b]) => (a + b) / 2).sort((a, b) => a - b);
  const out: number[] = [];
  for (let i = 0; i + 4 < doors.length; i += 5) out.push(doors.slice(i, i + 5).reduce((a, b) => a + b, 0) / 5);
  return out.length ? out : [-11.4, 11.4];
}

/** Minimal stand-in used only while the Blender glb has not been exported yet. */
function buildFallbackPlatform(): THREE.Group {
  const g = new THREE.Group();
  const W = 12, Lx = 140;
  const floor = new THREE.Mesh(new THREE.BoxGeometry(Lx, 0.2, W), new THREE.MeshStandardMaterial({ color: 0xb9b6b0, roughness: 0.6 }));
  floor.position.y = -0.1;
  g.add(floor);
  for (const s of [-1, 1]) {
    const psd = new THREE.Mesh(new THREE.BoxGeometry(Lx, 2.6, 0.08), new THREE.MeshStandardMaterial({ color: 0xaab3b6, transparent: true, opacity: 0.35 }));
    psd.position.set(0, 1.3, s * 5.88);
    g.add(psd);
    const col = new THREE.Mesh(new THREE.BoxGeometry(Lx, 2.6, 0.1), new THREE.MeshBasicMaterial());
    col.name = s > 0 ? 'COL_PSD_S' : 'COL_PSD_N';
    col.position.copy(psd.position);
    g.add(col);
  }
  const mk = (name: string, x: number, z: number) => {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(x, 0, z);
    g.add(o);
  };
  mk('ANCHOR_ExitBoard', -9, 0);
  mk('ANCHOR_Escalator', -8, 1.45);
  mk('ANCHOR_Board_S', 18, 5.1);
  mk('ANCHOR_Board_N', -18, -5.1);
  mk('NPC_Staff_01', -10.6, -1.9);
  return g;
}

export default (ctx: SceneContext) => new PlatformScene(ctx);
