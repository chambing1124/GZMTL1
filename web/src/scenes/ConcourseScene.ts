import * as THREE from 'three';
import { applyStationPalette, restyleStationNpcs } from '../world/stationStyle';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GameScene, SceneContext, SceneParams, ProgressFn, Prepared } from './types';
import type { Exit, NpcDef, Station } from '../api/types';
import { CollisionWorld } from '../core/Collision';
import { disposeObject } from '../core/Assets';
import { i18n, t, L } from '../core/i18n';
import type { Interactable } from '../core/Interactor';
import { DEFAULT_LOOK } from '../core/Engine';
import { Beacon, textBoard } from '../world/markers';
import { NpcFigure } from '../world/npc';
import { Character, outfitFor } from '../world/character';
import { CrowdAnimationSystem, syncWalkMotion } from '../systems/CrowdAnimationSystem';
import { BANDS, ESC, ESC_SPEED, HANDOVER_DOWN_X, RISE, bandAt, bandWalls } from '../world/escalator';
import { openExitBoard } from '../ui/panels/exitBoard';
import { chime } from '../world/audio';
import { openDialog } from '../ui/panels/dialog';
import { Guide, NavGrid, type GuideGoal } from '../world/guide';

const TEX = '/assets/textures/surfaces/';
const tr = (zh: string, en: string) => (i18n.lang === 'zh' ? zh : en);
const SIGN = '/assets/textures/signage/';

/**
 * Concourse layout, in the platform kit's x / z frame (see world/escalator.ts) with the concourse floor
 * at y = 0: the escalators arrive through a floor opening at x -1.2 .. 7.5, the paid area runs to the
 * fare-gate line at x = GATE_X, the unpaid hall beyond it has the ticket machines and the exits.
 */
const HALL = { x0: -14, x1: 62, z0: -14, z1: 14, h: 4.2 };
const VOID = { x0: -1.2, x1: 7.5, z0: -2.3, z1: 2.3 };
const GATE_X = 24;
const GATE_Z = [-9.5, -7.4, -5.3, -3.2, -1.1, 1.1, 3.2, 5.3, 7.4, 9.5]; // cabinet centres; passages between
/** exit passage slots on the unpaid side: [x, z, wall normal into the hall (nx, nz)] */
const SLOTS: Array<[number, number, number, number]> = [
  [34, HALL.z0, 0, 1],
  [44, HALL.z0, 0, 1],
  [54, HALL.z0, 0, 1],
  [HALL.x1, -6, -1, 0],
  [HALL.x1, 6, -1, 0],
  [54, HALL.z1, 0, -1],
  [44, HALL.z1, 0, -1],
  [34, HALL.z1, 0, -1],
];

interface ExitSlot {
  exit: Exit;
  x: number;
  z: number;
  nx: number;
  nz: number;
}

/**
 * Station concourse (站厅): reached by riding the escalator up from the platform (the platform hands
 * over mid-flight) or by coming in from the street. Fare gates, the customer service centre with a
 * member of staff, ticket machines, passengers, and lettered exit passages. Floor arrows and a guide
 * line at the top of the screen show the way out (to the exits that lead into a street scene) or, when
 * coming in, the way down to the trains (feedback items 9 and 12).
 */
export class ConcourseScene implements GameScene<'concourse'> {
  /** 扶梯载人状态（由 update 驱动） */
  private ride: { from: THREE.Vector3; to: THREE.Vector3; t: number; down: boolean } | null = null;

  get collisionWorld() { return this.collision; }
  /** Interactions built by the concourse, for the single-scene Xilang merge. */
  get interactables() { return this.items; }
  /** keep the original escalator step textures and concourse NPCs running when used in StationWorld */
  animate(dt: number, time = 0, offset?: THREE.Vector3) {
    for (const s of this.steps) s.tex.offset.x += s.dir * ESC_SPEED * dt * 2.5;
    if (this.npcs.length) {
      const p = offset ? this.ctx.player.position.clone().sub(offset) : this.ctx.player.position;
      for (const n of this.npcs) {
        const d = n.position.distanceTo(p);
        n.update(time, d < 5.5 ? p : undefined);
      }
    }
  }
  readonly id = 'concourse' as const;
  readonly scene = new THREE.Scene();
  private collision = new CollisionWorld(4);
  private station!: Station;
  private params!: SceneParams['concourse'];
  private items: Interactable[] = [];
  private beacons: Beacon[] = [];
  private npcs: NpcFigure[] = [];
  private people: Array<{ c: Character; path?: Array<[number, number]>; leg: number }> = [];
  private readonly crowdAnimation = new CrowdAnimationSystem();
  private steps: Array<{ tex: THREE.Texture; dir: number }> = [];
  private flaps: Array<{ obj: THREE.Object3D; z: number; open: number; side: number; pass: number }> = [];
  /** gate passages between the cabinets; `until` = open for the player until then (performance.now ms) */
  private passages: Array<{ z0: number; z1: number; until: number }> = [];
  private slots: ExitSlot[] = [];
  private platform: Prepared<'platform'> | null = null;
  private handingOff = false;
  private retryAt = 0;
  private left = false;
  private grid: NavGrid | null = null;
  private guide: Guide | null = null;

  constructor(private readonly ctx: SceneContext, private readonly embedded = false) {}

  connectHall(group: THREE.Group, collision: CollisionWorld, inStation: () => boolean, onExit: (at: THREE.Vector3, ref: string) => void) {
    const offset = group.position;
    for (const seg of this.collision.segments()) {
      const gate = Math.abs(seg.ax - GATE_X) <= 1 && Math.abs(seg.bx - GATE_X) <= 1;
      const sideWall = seg.az === seg.bz && (seg.az === HALL.z0 || seg.az === HALL.z1);
      const endWall = seg.ax === HALL.x1 && seg.bx === HALL.x1;
      if (!gate && !sideWall && !endWall) continue;
      collision.addSegment(seg.ax + offset.x, seg.az + offset.z, seg.bx + offset.x, seg.bz + offset.z, offset.y, offset.y + 3);
    }
    this.passages.forEach((pass, i) => {
      const x = offset.x + GATE_X;
      const barrier = collision.addSegment(x, offset.z + pass.z0, x, offset.z + pass.z1, offset.y, offset.y + 3);
      this.embeddedGates.push({ pass: i, barrier });
    });
    for (const it of this.items) {
      if (!it.id.startsWith('gate-') && it.kind !== 'talk' && it.kind !== 'exit') continue;
      const position = it.position.clone().add(offset);
      const slot = this.slots.find(s => it.id === 'exit-' + s.exit.ref);
      if (it.kind === 'exit' && (!slot || slot.exit.status !== 'open' || !slot.exit.scene)) continue;
      this.ctx.interactor.add({ ...it, position, needsFacing: false,
        enabled: () => inStation() && Math.abs(this.ctx.player.position.y - offset.y) < 2 && (it.enabled?.() ?? true),
        label: it.id.startsWith('gate-') ? () => this.ctx.player.position.x < offset.x + GATE_X ? '刷卡出闸' : '刷卡进闸' : it.label,
        onActivate: slot ? () => onExit(position, slot.exit.ref) : it.onActivate });
    }
    this.hallOffset = offset.x;
    const exit = this.items.find(it => it.kind === 'exit');
    return exit ? { ref: exit.id.slice(5), position: exit.position.clone().add(offset) } : null;
  }
  private hallOffset = 0;
  private embeddedGates: { pass: number; barrier: ReturnType<CollisionWorld['addSegment']> }[] = [];
  updateEmbeddedGates(dt: number) {
    const now = performance.now();
    for (const g of this.embeddedGates) g.barrier.enabled = now >= this.passages[g.pass].until;
    for (const f of this.flaps) {
      const target = now < this.passages[f.pass].until ? 1 : 0;
      f.open += (target - f.open) * Math.min(1, dt * 8);
      f.obj.scale.z = 1 - 0.85 * f.open;
      f.obj.position.z = f.z + f.side * 0.37 * f.open;
    }
  }

  async load(p: SceneParams['concourse'], progress: ProgressFn) {
    this.params = p;
    this.station = await this.ctx.api.station(p.station);
    progress(0.2);
    await this.buildHall();
    progress(0.55);
    if (!this.embedded) await this.buildEscalators();
    this.buildGates();
    await this.buildExits();
    progress(0.75);
    await this.addPeople();
    this.lights();
    // route grid for the guide: 25 cm cells, so the 0.6 m gate passages stay open
    this.grid = new NavGrid(this.collision, HALL.x0, HALL.z0, HALL.x1, HALL.z1, 0.25);
    progress(1);
  }

  // ------------------------------------------------------------------ geometry helpers
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private put(m: THREE.Material, g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0) {
    g.rotateY(ry);
    g.translate(x, y, z);
    const ng = g.index ? g.toNonIndexed() : g;
    (this.parts.get(m) ?? this.parts.set(m, []).get(m)!).push(ng);
  }
  private box(m: THREE.Material, x: number, y: number, z: number, w: number, hgt: number, d: number, ry = 0) {
    this.put(m, new THREE.BoxGeometry(w, hgt, d), x, y + hgt / 2, z, ry);
  }
  /** box with UVs in metres (for tiled textures) */
  private tiled(m: THREE.Material, x: number, y: number, z: number, w: number, hgt: number, d: number, tile = 1) {
    const g = new THREE.BoxGeometry(w, hgt, d);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const dims = [
      [d, hgt],
      [d, hgt],
      [w, d],
      [w, d],
      [w, hgt],
      [w, hgt],
    ];
    for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) uv.setXY(f * 4 + k, (uv.getX(f * 4 + k) * dims[f][0]) / tile, (uv.getY(f * 4 + k) * dims[f][1]) / tile);
    this.put(m, g, x, y + hgt / 2, z);
  }
  private flush(group: THREE.Group) {
    for (const [m, geos] of this.parts) {
      const withUv = geos.filter((g) => g.attributes.uv), noUv = geos.filter((g) => !g.attributes.uv);
      for (const set of [withUv, noUv]) {
        if (!set.length) continue;
        for (const g of set) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        const merged = mergeGeometries(set, false);
        if (!merged) continue;
        const mesh = new THREE.Mesh(merged, m);
        mesh.receiveShadow = true;
        group.add(mesh);
      }
    }
    this.parts.clear();
  }
  private async tex(name: string, repeat = false) {
    const t0 = await this.ctx.assets.texture(TEX + name + '.png').catch(() => null);
    if (t0) {
      (t0.userData as { shared?: boolean }).shared = true;
      if (repeat) t0.wrapS = t0.wrapT = THREE.RepeatWrapping;
    }
    return t0;
  }
  private sign(lines: Parameters<typeof textBoard>[0], w: number, hgt: number, x: number, y: number, z: number, ry: number, bg = '#1e2226', px: [number, number] = [1024, 256]) {
    const tx = textBoard(lines, px[0], px[1], bg);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hgt), new THREE.MeshStandardMaterial({ map: tx, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0.35, roughness: 0.6 }));
    m.position.set(x, y, z);
    m.rotation.y = ry;
    this.scene.add(m);
    return m;
  }

  // ------------------------------------------------------------------ hall
  private async buildHall() {
    const g = new THREE.Group();
    g.name = 'concourse_hall';
    const floor = new THREE.MeshStandardMaterial({ name: "M_Hall_Floor", color: 0xd9d6d0, roughness: 0.55, map: (await this.tex('T_Floor_Granite600', true)) ?? undefined });
    const wall = new THREE.MeshStandardMaterial({ name: "M_Hall_Wall", color: 0xe8e6e1, roughness: 0.5, map: (await this.tex('T_Wall_EnamelPanel', true)) ?? undefined });
    const ceil = new THREE.MeshStandardMaterial({ name: "M_Hall_Slats", color: 0xb9bcbf, roughness: 0.6, map: (await this.tex('T_Ceiling_AluStrip', true)) ?? undefined });
    const col = new THREE.MeshStandardMaterial({ name: "M_Hall_Pier", color: 0xd2d0ca, roughness: 0.4 });
    const light = new THREE.MeshStandardMaterial({ name: "M_Hall_Light", color: 0xffffff, emissive: 0xf4f8fa, emissiveIntensity: 2.0 });
    const yellow = new THREE.MeshStandardMaterial({ color: 0xe0b23a, roughness: 0.6 });
    // In StationWorld the hall origin is 8 m east of the platform edge and the incline ends at 11 m.
    const opening = this.embedded ? { ...VOID, x1: 3 } : VOID;
    // floor around the escalator opening (four slabs), 1.2 m texture tiles
    const { x0, x1, z0, z1, h: H } = HALL;
    this.tiled(floor, (x0 + opening.x0) / 2, -0.1, 0, opening.x0 - x0, 0.1, z1 - z0, 1.2);
    this.tiled(floor, (opening.x1 + x1) / 2, -0.1, 0, x1 - opening.x1, 0.1, z1 - z0, 1.2);
    this.tiled(floor, (opening.x0 + opening.x1) / 2, -0.1, (z0 + opening.z0) / 2, opening.x1 - opening.x0, 0.1, opening.z0 - z0, 1.2);
    this.tiled(floor, (opening.x0 + opening.x1) / 2, -0.1, (opening.z1 + z1) / 2, opening.x1 - opening.x0, 0.1, z1 - opening.z1, 1.2);
    // 洞口四周压边收口：四条与地面齐平的压条，遮住四块楼板的接缝
    {
      const rimW = 0.62, rimY = 0.0;
      const midX = (opening.x0 + opening.x1) / 2, midZ = 0, vw = opening.x1 - opening.x0, vd = opening.z1 - opening.z0;
      this.tiled(floor, midX, rimY - 0.02, opening.z0 - rimW / 2 + 0.02, vw + rimW, 0.1, rimW, 1.2);
      this.tiled(floor, midX, rimY - 0.02, opening.z1 + rimW / 2 - 0.02, vw + rimW, 0.1, rimW, 1.2);
      this.tiled(floor, opening.x0 - rimW / 2 + 0.02, rimY - 0.02, midZ, rimW, 0.1, vd + rimW, 1.2);
      this.tiled(floor, opening.x1 + rimW / 2 - 0.02, rimY - 0.02, midZ, rimW, 0.1, vd + rimW, 1.2);
    }
    this.tiled(ceil, (x0 + x1) / 2, H, 0, x1 - x0, 0.1, z1 - z0, 2.0);
    // walls (exit openings are cut in buildExits by leaving gaps: walls are built per span there)
    this.tiled(wall, x0, 0, 0, 0.2, H, z1 - z0, 1.2);
    const plinth = new THREE.MeshStandardMaterial({ name: "M_Hall_Gate", color: 0x777570 });
    for (let x = -9; x <= 54; x += 9) {
      if (x > opening.x0 - 1 && x < opening.x1 + 1) continue;
      for (const z of [-7, 7]) {
        if (Math.abs(x - GATE_X) < 2) continue;
        this.tiled(col, x, 0, z, 0.8, H, 0.8, 1.6);
        this.box(plinth, x, 0, z, 0.82, 0.16, 0.82);
        this.box(plinth, x, H - 0.13, z, 0.87, 0.13, 0.87);
        this.collision.addBox(x, z, 0.85, 0.85);
      }
    }
    // light strips along the hall
    for (const z of [-10, -4, 4, 10]) this.box(light, (x0 + x1) / 2, H - 0.06, z, x1 - x0 - 2, 0.04, 0.22);
    // yellow edge strip and tactile line round the opening
    for (const z of [opening.z0 - 0.4, opening.z1 + 0.4]) this.box(yellow, (opening.x0 + opening.x1) / 2, 0.001, z, opening.x1 - opening.x0 + 0.8, 0.006, 0.3);
    this.flush(g);
    this.scene.add(g);
    // hall boundary (exit walls are added with their openings in buildExits)
    this.collision.addSegment(x0 + 0.1, z0, x0 + 0.1, z1);
    // the escalator opening: guard rails on its sides and far end; the top ends of the flights stay open
    const glass = new THREE.MeshStandardMaterial({ color: 0xcfdde0, roughness: 0.05, transparent: true, opacity: 0.28, depthWrite: false });
    const rail = new THREE.MeshStandardMaterial({ color: 0xc9ccce, roughness: 0.3, metalness: 0.85 });
    const gg = new THREE.Group();
    const guard = (ax: number, az: number, bx: number, bz: number) => {
      const len = Math.hypot(bx - ax, bz - az), ry = Math.atan2(-(bz - az), bx - ax);
      this.put(glass, new THREE.BoxGeometry(len, 1.05, 0.02), (ax + bx) / 2, 0.53, (az + bz) / 2, ry);
      this.put(rail, new THREE.BoxGeometry(len, 0.05, 0.07), (ax + bx) / 2, 1.08, (az + bz) / 2, ry);
      this.collision.addSegment(ax, az, bx, bz);
    };
    guard(opening.x0, opening.z0, opening.x1, opening.z0);
    guard(opening.x0, opening.z1, opening.x1, opening.z1);
    guard(opening.x0, opening.z0, opening.x0, opening.z1);
    this.flush(gg);
    this.scene.add(gg);
    bandWalls((ax, az, bx, bz) => this.collision.addSegment(ax, az, bx, bz), { bottomOpen: false, topOpen: true, xMin: opening.x0 });
    // station name and line map on the paid-side wall
    const nameTex = await this.ctx.assets.texture(`${SIGN}T_Sign_StationName_${this.station.key}.png`, { wrap: false }).catch(() => null);
    if (nameTex) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), new THREE.MeshStandardMaterial({ map: nameTex, emissive: 0xffffff, emissiveMap: nameTex, emissiveIntensity: 0.25 }));
      m.position.set(x0 + 0.12, 2.6, -4);
      m.rotation.y = Math.PI / 2;
      this.scene.add(m);
    }
    const mapTex = await this.ctx.assets.texture(`${SIGN}T_LineMap_Poster_${this.station.key}.png`, { wrap: false }).catch(() => null);
    if (mapTex) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.0), new THREE.MeshStandardMaterial({ map: mapTex, roughness: 0.5 }));
      m.position.set(x0 + 0.12, 1.6, 4);
      m.rotation.y = Math.PI / 2;
      this.scene.add(m);
      const pos = new THREE.Vector3(x0 + 1.2, 0, 4);
      this.items.push({ id: 'linemap', kind: 'info', position: pos, radius: 2.6, label: () => `${t('read')} · ${i18n.lang === 'zh' ? '线路图' : 'Line map'}`, onActivate: () => this.ctx.nav.openLineMap(true, this.station.key) });
    }
  }

  // ------------------------------------------------------------------ escalators (upper part, coming up through the opening)
  private async buildEscalators() {
    const stepTexBase = await this.ctx.assets.texture(TEX + 'T_Escalator_Step.png').catch(() => null);
    const steel = new THREE.MeshStandardMaterial({ color: 0xb9bcbe, roughness: 0.3, metalness: 0.8 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x8c9096, roughness: 0.55, metalness: 0.35 });   // 原来是 0x3a3d40，渲染成大片黑块
    const glass = new THREE.MeshStandardMaterial({ color: 0xcfdde0, roughness: 0.05, transparent: true, opacity: 0.3, depthWrite: false });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.6 });
    const g = new THREE.Group();
    g.name = 'concourse_escalators';
    const xs: number[] = [];
    for (let x = VOID.x0; x < ESC.x1; x += 0.4) xs.push(x);
    xs.push(ESC.x1);
    for (const b of BANDS) {
      const y = (x: number) => b.y(x) - RISE;
      // walking surface: strip of quads following the profile (steps texture on the escalators, stone on the stair)
      let mat: THREE.Material = steel;
      if (b.dir && stepTexBase) {
        const tx = stepTexBase.clone();
        tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
        tx.repeat.set(1, 1);
        tx.rotation = Math.PI / 2; tx.center.set(0.5, 0.5);
        tx.needsUpdate = true;
        this.steps.push({ tex: tx, dir: b.dir });
        mat = new THREE.MeshStandardMaterial({ color: 0x9a9da0, roughness: 0.45, metalness: 0.6, map: tx });
      } else if (!b.dir) mat = new THREE.MeshStandardMaterial({ color: 0xb4b0a8, roughness: 0.8 });
      const pos: number[] = [], uv: number[] = [];
      let along = 0;
      for (let i = 0; i < xs.length - 1; i++) {
        const xa = xs[i], xb = xs[i + 1], ya = y(xa), yb = y(xb);
        const seg = Math.hypot(xb - xa, yb - ya);
        pos.push(xa, ya + 0.02, b.z0, xb, yb + 0.02, b.z0, xb, yb + 0.02, b.z1, xa, ya + 0.02, b.z0, xb, yb + 0.02, b.z1, xa, ya + 0.02, b.z1);
        const u0 = along / 0.4, u1 = (along + seg) / 0.4;
        uv.push(0, u0, 0, u1, 1, u1, 0, u0, 1, u1, 1, u0);
        along += seg;
      }
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      sg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      sg.computeVertexNormals();
      const surf = new THREE.Mesh(sg, mat);
      surf.receiveShadow = true;
      g.add(surf);
      // balustrades: skirt, glass panel and handrail on both sides, following the incline
      for (const z of [b.z0, b.z1]) {
        for (let i = 0; i < xs.length - 1; i++) {
          const xa = xs[i], xb = xs[i + 1], ya = y(xa), yb = y(xb);
          const len = Math.hypot(xb - xa, yb - ya), ang = Math.atan2(yb - ya, xb - xa);
          const mid = (x: number, yy: number) => new THREE.Vector3((xa + xb) / 2, (ya + yb) / 2 + yy, z + x);
          const piece = (m: THREE.Material, hgt: number, d: number, off: number, yy: number) => {
            const pg = new THREE.BoxGeometry(len + 0.01, hgt, d);
            pg.rotateZ(ang);
            const c = mid(off, yy);
            pg.translate(c.x, c.y, c.z);
            (this.parts.get(m) ?? this.parts.set(m, []).get(m)!).push(pg.toNonIndexed());
          };
          if (b.dir) {
            piece(steel, 0.12, 0.04, 0, 0.08);
            piece(glass, 0.85, 0.02, 0, 0.58);
            piece(rubber, 0.08, 0.09, 0, 1.04);
          } else piece(dark, 0.95, 0.05, 0, 0.47);
        }
      }
    }
    // truss underside of each escalator (dark), so the opening does not look hollow
    this.flush(g);
    this.scene.add(g);
    // signs over the flights
    // read from the hall (walking -X to the down escalator) / by riders arriving up (looking +X)
    this.sign([{ text: '↓ 往站台 To platforms', size: 70, weight: 700 }], 3.2, 0.5, 7.8, 3.1, -1.45, Math.PI / 2, '#1e2226', [1024, 160]);
    this.sign([{ text: '↑ 出站 Way out', size: 70, weight: 700, color: '#f3d03e' }], 3.2, 0.5, 9.5, 3.1, 1.45, -Math.PI / 2, '#1e2226', [1024, 160]);
  }

  // ------------------------------------------------------------------ fare gates and the customer service centre
  private buildGates() {
    const g = new THREE.Group();
    g.name = 'gates';
    const body = new THREE.MeshStandardMaterial({ name: "M_Hall_Gate", color: 0xc8cbce, roughness: 0.35, metalness: 0.7 });
    const top = new THREE.MeshStandardMaterial({ color: 0x2a2d31, roughness: 0.5 });
    const reader = new THREE.MeshStandardMaterial({ color: 0x4aa3d8, emissive: 0x2a7fc0, emissiveIntensity: 0.8 });
    const glass = new THREE.MeshStandardMaterial({ name: "M_Hall_Glass", color: 0x8c9e98, roughness: 0.12, transparent: true, opacity: 0.48, depthWrite: false });
    const led = new THREE.MeshStandardMaterial({ color: 0x21583a, emissive: 0x27d780, emissiveIntensity: 1.1 });
    const blocked = new THREE.MeshStandardMaterial({color:0x9d2120,emissive:0xf22519});
    for (const z of GATE_Z) {
      for (const side of [-1,1]) {
        this.box(top,GATE_X,.17,z+side*.152,.91,.012,.006);
        this.box(body,GATE_X,.19,z+side*.155,.89,.72,.009);
        for(const x of [-.39,.39]) this.box(top,GATE_X+x,.81,z+side*.162,.028,.028,.008);
      }
      for (const end of [-1, 1]) {
        const hood = GATE_X + end*.295;
        // Recessed validator slot, return lip and steel kick plate.
        const nose = GATE_X + end*.719;
        this.box(body,nose,.716,z,.02,.062,.178);
        this.box(top,nose+end*.012,.731,z,.01,.025,.139);
        this.box(body,nose,.694,z,.045,.018,.178);
        this.box(body,GATE_X+end*.704,.111,z,.012,.116,.28);
        for(const d of [-1,1]) {
          this.box(body,GATE_X+end*.704,.241,z+d*.127,.012,.398,.018);
          this.box(led,GATE_X+end*.47,1.153,z+d*.064,.109,.004,.006);
        }
        this.box(body,hood,.99,z,.133,.103,.26);
        this.box(top,GATE_X+end*.653,.97,z,.094,.089,.273);
        this.box(led,GATE_X+end*.703,1.013,z,.008,.013,.19);
        for(const d of [-1,1]){
          this.box(top,GATE_X+end*.365,.325,z+d*.163,.223,.535,.012);
          this.box(glass,GATE_X+end*.365,.349,z+d*.173,.195,.49,.01);
        }
        this.put(top,new THREE.BoxGeometry(.092,.213,.25).rotateZ(end*.27),hood,1.132,z);
        this.put(reader,new THREE.BoxGeometry(.01,.118,.193).rotateZ(end*.27),hood+end*.048,1.151,z);
        this.box(body,GATE_X+end*.693,.086,z,.032,.014,.302);
        this.box(top, GATE_X + end * 0.702, 0.66, z, 0.01, 0.29, 0.24);
        this.box(led, GATE_X + end * 0.709, 0.81, z, 0.008, 0.042, 0.14);
        this.box(top, GATE_X + end * 0.703, 0.32, z, 0.012, 0.19, 0.18);
        // Two luminous chevrons on the reader face.
        for (const dir of [-1, 1]) {
          const stroke = new THREE.BoxGeometry(0.009, 0.027, 0.088).rotateX(dir * 0.74);
          if(z===GATE_Z[0] || z===GATE_Z[GATE_Z.length-1]){
            stroke.scale(1,1,1.65);
            this.put(blocked,stroke,GATE_X+end*.715,.416,z);
          } else this.put(led, stroke, GATE_X + end * 0.713, 0.411, z + dir * 0.03, 0);
        }
        this.box(body, GATE_X + end * 0.47, 1.04, z, 0.26, 0.085, 0.24);
        this.box(top, GATE_X + end * 0.47, 1.125, z, 0.24, 0.014, 0.228);
        for (const side of [-1, 1]) this.box(top, GATE_X + end * 0.52, 0.1, z + side * 0.15, 0.012, 0.9, 0.008);
      }
      this.box(top, GATE_X, 0, z, 1.42, 0.07, 0.313);
      this.tiled(body, GATE_X, 0, z, 1.4, 1.0, 0.3);
      this.box(top, GATE_X, 1.0, z, 1.4, 0.04, 0.32);
      this.box(reader, GATE_X - 0.45, 1.14, z, 0.18, 0.012, 0.17);
      this.box(reader, GATE_X + 0.45, 1.14, z, 0.18, 0.012, 0.17);
      this.collision.addBox(GATE_X, z, 1.4, 0.34);
    }
    // flaps in each passage: they open for passers-by, and for the player once they tap a card on the reader
    for (let i = 0; i < GATE_Z.length - 1; i++) {
      const zc = (GATE_Z[i] + GATE_Z[i + 1]) / 2;
      this.passages.push({ z0: GATE_Z[i] + 0.17, z1: GATE_Z[i + 1] - 0.17, until: 0 });
      for (const side of [-1, 1]) {
        const flap = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.63, 0.85), glass);
        flap.name = 'gate_flap';
        flap.position.set(GATE_X, 0.75, zc + side * 0.45);
        g.add(flap);
        this.flaps.push({ obj: flap, z: zc + side * 0.45, open: 0, side, pass: i });
      }
      this.items.push({
        id: `gate-${i}`,
        kind: 'generic',
        position: new THREE.Vector3(GATE_X, 0, zc),
        radius: 2.2,
        enabled: () => performance.now() > this.passages[i].until,
        label: () => (this.paid() ? tr('刷卡出闸', 'Tap card to exit') : tr('刷卡进闸', 'Tap card to enter')),
        onActivate: () => this.tap(i),
      });
    }
    // railings from the outer gates to the walls
    for (const [a, b] of [
      [HALL.z0, GATE_Z[0] - 0.15],
      [GATE_Z[GATE_Z.length - 1] + 0.15, HALL.z1],
    ]) {
      for (let i = 0; i <= 3; i++) {
        const supportZ = a + (b - a) * i / 3;
        this.box(body, GATE_X, 0, supportZ, 0.069, 1.1, 0.054);
        this.box(body, GATE_X, 0, supportZ, 0.135, 0.045, 0.135);
      }
      for(let bay=0;bay<3;bay++){
        const z=a+(bay+.5)*(b-a)/3, span=(b-a)/3;
        this.box(glass,GATE_X,.15,z,.022,.9,span-.073);
        this.box(body,GATE_X,.105,z,.045,.046,span);
        this.box(top,GATE_X,.102,z,.05,.014,span);
        this.box(top,GATE_X,.56,z,.03,.108,.35);
        this.box(led,GATE_X,.599,z,.035,.021,.239);
        this.box(body,GATE_X,.78,z,.032,.054,span);
        for(const s of [-1,1]) for(const y of [.24,.93])
          this.box(body,GATE_X,y,z+s*(span/2-.053),.052,.058,.083);
      }
      this.put(body,new THREE.CylinderGeometry(.034,.034,b-a,12).rotateX(Math.PI/2),GATE_X,1.106,(a+b)/2);
      this.box(body,GATE_X,.961,(a+b)/2,.037,.021,b-a);
      this.collision.addSegment(GATE_X, a, GATE_X, b);
    }
    // customer service centre on the paid side, by the south railing
    const booth = new THREE.MeshStandardMaterial({ color: 0x737976, roughness: 0.5 });
    const counter = new THREE.MeshStandardMaterial({ color: 0xe9e6df, roughness: 0.4 });
    this.box(booth,19,0,12,5,1.04,3.4);
    this.box(body,19,.946,10.14,5.07,.104,.59);
    this.box(top,19,.055,9.888,4.18,.084,.038);
    for(const dx of [-1.38,-.46,.46,1.38]) this.box(body,19+dx,.144,9.889,.017,.793,.036);
    this.box(counter,19,1.04,13.58,5,1.56,.18);
    this.box(body,19,2.42,12,5,.18,3.4);
    for(const x of [16.54,17.9,20.1,21.46]) this.box(body,x,1.04,10.29,.066,1.38,.072);
    for(const x of [16.54,21.46]) this.box(glass,x,1.04,12,.024,1.38,3.29);
    for(const x of [18,20]){
      this.box(top,x,1.04,10.66,.064,.24,.08);
      this.box(top,x,1.22,10.66,.45,.28,.05);
    }
    this.box(counter, 19, 0, 10.15, 4.2, 1.05, 0.5);
    this.box(glass, 19, 1.05, 10.3, 4.2, 1.3, 0.03);
    this.collision.addBox(19, 11.8, 5.2, 4.2);
    this.flush(g);
    this.scene.add(g);
    this.sign([{ text: '客服中心', size: 110, weight: 700 }, { text: 'Customer Service Centre', size: 54, color: '#cfd6dc' }], 3.6, 0.8, 19, 2.95, 10.12, Math.PI, '#244a66');
    this.sign([{ text: '出口 Exit  ↑', size: 96, weight: 700, color: '#f3d03e' }], 3.0, 0.55, GATE_X - 0.3, 3.2, 0, -Math.PI / 2, '#1e2226', [1024, 180]);
  }

  // ------------------------------------------------------------------ exits
  private async buildExits() {
    const exits = [...this.station.exits].sort((a, b) => a.ref.localeCompare(b.ref)).slice(0, SLOTS.length);
    const wall = new THREE.MeshStandardMaterial({ name: "M_Hall_Wall", color: 0xe8e6e1, roughness: 0.5 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2b2d30, roughness: 0.8 });
    const stairM = new THREE.MeshStandardMaterial({ color: 0xbdb9b1, roughness: 0.8 });
    const shutter = new THREE.MeshStandardMaterial({ color: 0x6b6e72, roughness: 0.5, metalness: 0.6 });
    const joint = new THREE.MeshStandardMaterial({color:0x898780,roughness:.71});
    const equipment = new THREE.MeshStandardMaterial({name:'M_Hall_Gate',color:0x98978f,metalness:.44,roughness:.5});
    const red = new THREE.MeshStandardMaterial({color:0xa42e22,roughness:.56});
    const panelLight = new THREE.MeshStandardMaterial({color:0xfff5e4,emissive:0xfff6e6,emissiveIntensity:1.28});
    const g = new THREE.Group();
    g.name = 'exits';
    const W = 3.2; // passage width
    const visibleExits = this.embedded ? exits.filter(e => e.scene && e.status === 'open').slice(0, 1) : exits;
    visibleExits.forEach((e, i) => {
      const [x, z, nx, nz] = this.embedded ? [HALL.x1, 0, -1, 0] : SLOTS[i];
      this.slots.push({ exit: e, x, z, nx, nz });
    });
    // walls with openings: north / south walls along x from GATE_X - 30 to HALL.x1, east wall along z
    const openings = (axis: 'x' | 'z', fixed: number) =>
      this.slots.filter((s) => (axis === 'x' ? s.z === fixed : s.x === fixed)).map((s) => (axis === 'x' ? s.x : s.z)).sort((a, b) => a - b);
    for (const zw of [HALL.z0, HALL.z1]) {
      let a = HALL.x0;
      for (const ox of [...openings('x', zw), HALL.x1 + W / 2]) {
        const b = Math.min(HALL.x1, ox - W / 2);
        if (b > a) {
          this.tiled(wall, (a + b) / 2, 0, zw, b - a, HALL.h, 0.2, 1.62);
          this.tiled(shutter, (a+b)/2, 0, zw, b-a, 0.15, 0.24);
          const inward=-Math.sign(zw);
          const facing=(mat:THREE.Material,x:number,y:number,w:number,h:number,d:number)=>
            this.box(mat,x,y,zw+inward*d,w,h,.022);
          facing(dark,(a+b)/2,.018,b-a,.064,.134);
          facing(equipment,(a+b)/2,.082,b-a,.069,.137);
          // The enamel texture carries filtered seams. Subpixel metal strips shimmer at a distance.
          facing(equipment,(a+b)/2,3.74,b-a,.044,.142);
          facing(joint,(a+b)/2,3.79,b-a,.148,.129);
          facing(joint,(a+b)/2,.153,b-a,.027,.134);

          for(let x=a+3.4;x<b-1.2;x+=9.52){
            if(zw>0 && x>15 && x<22) continue;
            facing(dark,x,.22,1.03,1.64,.127);
            facing(equipment,x,.245,.985,1.59,.144);
            for(const dir of [-1,1]){
              facing(shutter,x+dir*.48,.252,.022,1.57,.163);
              facing(joint,x+dir*.238,1.775,.443,.017,.161);
              facing(dark,x+dir*.064,.96,.017,.081,.183);
            }
            facing(panelLight,x-.246,1.472,.162,.032,.177);
            facing(shutter,x,.243,.981,.035,.162);
            facing(shutter,x,.25,.013,1.56,.158);
            facing(red,x-.24,1.45,.27,.083,.16);
            facing(dark,x+.065,.94,.036,.146,.164);
            for(let i=0;i<5;i++) facing(dark,x+.25,.38+i*.036,.32,.013,.159);
            facing(red,x-.38,1.98,.145,.165,.14);
            facing(panelLight,x-.38,2.014,.081,.066,.156);
            facing(dark,x-.696,.29,.164,.608,.154);
            facing(red,x-.696,.307,.138,.55,.176);
            facing(equipment,x-.696,.761,.135,.058,.194);
            facing(red,x-.696,.89,.067,.089,.158);
            for(const h of [.33,1.63]) facing(dark,x+.45,h,.026,.108,.159);
            if(x+3.4<b-.65){
              facing(dark,x+2.72,.69,1.18,1.84,.132);
              facing(panelLight,x+2.72,.75,1.064,1.72,.157);
              facing(red,x+2.72,2.27,1.064,.2,.174);
              for(let i=0;i<6;i++) facing(shutter,x+2.63,1.84-i*.113,.69-(i%3)*.083,.019,.173);
            }
          }
          this.tiled(shutter, (a+b)/2, 3.94, zw, b-a, 0.26, 0.24);
          this.collision.addSegment(a, zw, b, zw);
        }
        a = ox + W / 2;
      }
    }
    {
      let a = HALL.z0;
      for (const oz of [...openings('z', HALL.x1), HALL.z1 + W / 2]) {
        const b = Math.min(HALL.z1, oz - W / 2);
        if (b > a) {
          this.box(wall, HALL.x1, 0, (a + b) / 2, 0.2, HALL.h, b - a);
          this.collision.addSegment(HALL.x1, a, HALL.x1, b);
        }
        a = oz + W / 2;
      }
    }
    // passages: short corridor with a stair rising to the street, lettered sign over the mouth
    for (const s of this.slots) {
      const open = s.exit.status === 'open';
      const ox = -s.nx, oz = -s.nz; // outward
      const along = (d: number) => [s.x + ox * d, s.z + oz * d] as [number, number];
      const ry = Math.atan2(ox, oz); // local +z points outward
      const corridor = (m: THREE.Material, d0: number, d1: number, y0: number, hgt: number, wide: number) => {
        const [cx, cz] = along((d0 + d1) / 2);
        const gw = new THREE.BoxGeometry(wide, hgt, d1 - d0);
        this.put(m, gw, cx, y0 + hgt / 2, cz, ry);
      };
      const length = this.embedded ? 1.5 : 8;
      for (const side of [-1, 1]) {
        const [cx, cz] = along(length / 2);
        const sx = cx + (s.nz !== 0 ? side * (W / 2 + 0.1) : 0), sz = cz + (s.nx !== 0 ? side * (W / 2 + 0.1) : 0);
        this.put(wall, new THREE.BoxGeometry(0.2, HALL.h, length), sx, HALL.h / 2, sz, ry);
        const [ax, az] = [s.x + (s.nz !== 0 ? side * (W / 2) : 0), s.z + (s.nx !== 0 ? side * (W / 2) : 0)];
        this.collision.addSegment(ax, az, ax + ox * length, az + oz * length);
      }
      corridor(dark, 0, length, HALL.h - 0.05, 0.1, W + 0.4);
      // stair up and away, then darkness (the street scene takes over from here)
      if (!this.embedded) for (let k = 0; k < 10; k++) corridor(stairM, 2.5 + k * 0.32, 2.5 + (k + 1) * 0.32, 0, 0.16 * (k + 1), W);
      if (this.embedded && open) {
        const glass = new THREE.MeshStandardMaterial({ color: 0xc8e5e8, transparent: true, opacity: 0.16, depthWrite: false, roughness: 0.18 });
        corridor(glass, 0.20, 0.25, 0, HALL.h, W);
        for (const side of [-1, 1]) {
          this.box(shutter, s.x + 0.22, 0, s.z + side * (W / 2 - 0.06), 0.14, HALL.h, 0.12);
          this.box(shutter, s.x + 0.28, 0.86, s.z + side * 0.16, 0.08, 0.68, 0.04);
        }
        corridor(shutter, 0.15, 0.3, 2.8, 0.12, W);
        corridor(stairM, 0, length, -0.26, 0.26, W);
        corridor(dark, 0.18, 0.28, 1.15, 0.07, W);
      } else corridor(dark, 6.2, 8, 0, HALL.h, W + 0.4);
      const [ex, ez] = along(2.4);
      this.collision.addSegment(ex - (s.nz !== 0 ? W / 2 : 0), ez - (s.nx !== 0 ? W / 2 : 0), ex + (s.nz !== 0 ? W / 2 : 0), ez + (s.nx !== 0 ? W / 2 : 0));
      if (!open) {
        corridor(shutter, 1.0, 1.1, 0, 3.2, W);
        const [hx, hz] = along(1.05);
        this.collision.addSegment(hx - (s.nz !== 0 ? W / 2 : 0), hz - (s.nx !== 0 ? W / 2 : 0), hx + (s.nz !== 0 ? W / 2 : 0), hz + (s.nx !== 0 ? W / 2 : 0));
      }
      // sign: letter plate + where it leads
      const [mx, mz] = along(-0.05);
      const leads = L(s.exit.leadsTo).split(/[、/;；,，]/)[0].replace(/\s*[（(].*$/, '').trim().slice(0, 22);
      this.sign(
        [
          { text: `${s.exit.ref}  ${i18n.lang === 'zh' ? '出口' : 'Exit'}`, size: 110, weight: 700, color: open ? '#f3d03e' : '#9aa0a6' },
          { text: open ? leads : i18n.lang === 'zh' ? '暂停使用' : 'Closed', size: 56, color: '#d7dbe0' },
        ],
        W, 0.85, mx, 3.4, mz, Math.atan2(s.nx, s.nz), '#1e2226',
      );
      const pos = new THREE.Vector3(...((): [number, number, number] => { const [px, pz] = along(-0.8); return [px, 0, pz]; })());
      this.items.push({
        id: `exit-${s.exit.ref}`,
        kind: 'exit',
        position: pos,
        radius: 2.6,
        needsFacing: false,
        label: () => `${i18n.lang === 'zh' ? '出站' : 'Exit'} · ${s.exit.ref} · ${L(s.exit.leadsTo).slice(0, 18)}`,
        onActivate: () => this.useExit(s.exit),
      });
      if (open && s.exit.scene) {
        const b = new Beacon('exit', 2.3);
        b.position.set(pos.x, 0, pos.z);
        this.scene.add(b);
        this.beacons.push(b);
      }
    }
    this.flush(g);
    this.scene.add(g);
    // the station's exit information board, as on the platform
    const ebTex = await this.ctx.assets.texture(`${SIGN}T_Sign_Exit_${this.station.key}.png`, { wrap: false }).catch(() => null);
    if (ebTex) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.9), new THREE.MeshStandardMaterial({ map: ebTex, emissive: 0xffffff, emissiveMap: ebTex, emissiveIntensity: 0.3 }));
      m.position.set(GATE_X + 4, 1.9, -13.85);
      this.scene.add(m);
      this.items.push({
        id: 'exit-board',
        kind: 'exit',
        position: new THREE.Vector3(GATE_X + 4, 0, -12.6),
        radius: 2.8,
        needsFacing: false,
        label: () => `${t('chooseExit')} · ${t('exitsTitle')}`,
        onActivate: () => openExitBoard(this.ctx.ui, { station: this.station, decide: (ref) => this.ctx.nav.tryExit(this.station.key, ref, { gate: this.paid() }) }),
      });
    }
  }

  /** inside the fare gates (paid area: platforms side) */
  private paid() {
    return this.ctx.player.position.x < GATE_X + this.hallOffset;
  }

  private tap(i: number) {
    this.passages[i].until = performance.now() + 4000;
    chime('open');
    this.ctx.ui.toast(this.paid() ? tr('已刷卡出闸', 'Card tapped: through you go') : tr('已刷卡进闸', 'Card tapped: through you go'), 'ok', 1600);
  }

  /** a closed passage is a wall at the flaps; the cabinets either side are walls already */
  private gateBlock(prevX: number) {
    const p = this.ctx.player.position;
    const pass = this.passages.find((q) => p.z > q.z0 - 0.3 && p.z < q.z1 + 0.3);
    if (!pass || performance.now() < pass.until) return;
    const lim = 0.32;
    if (prevX <= GATE_X - lim + 1e-3 && p.x > GATE_X - lim) p.x = GATE_X - lim;
    else if (prevX >= GATE_X + lim - 1e-3 && p.x < GATE_X + lim) p.x = GATE_X + lim;
  }

  private async useExit(e: Exit) {
    try {
      const r = await this.ctx.nav.tryExit(this.station.key, e.ref, { gate: false });
      if (!r.open) this.ctx.ui.toast(L(r.message), 'warn', 5000);
    } catch {
      this.ctx.ui.toast(t('error'), 'warn');
    }
  }

  // ------------------------------------------------------------------ people
  private async addPeople() {
    const defs = (await this.ctx.api.npcs(this.station.key)).filter((d) => d.scene === 'concourse' || d.scene === 'platform');
    const staff: NpcDef | undefined = defs.find((d) => d.scene === 'concourse') ?? defs.find((d) => d.role === 'staff');
    if (staff) {
      const def: NpcDef = { ...staff, id: staff.id + '-concourse', scene: 'concourse' };
      const fig = new NpcFigure(def);
      fig.position.set(17.6, 0, 9.3);
      fig.rotation.y = Math.PI * 0.9;
      this.scene.add(fig);
      this.npcs.push(fig);
      this.collision.addBox(17.6, 9.3, 0.6, 0.6);
      if (def.dialog) {
        this.items.push({
          id: 'npc-' + def.id,
          kind: 'talk',
          position: fig.position,
          radius: 2.6,
          label: () => `${t('talk')} · ${L(def.name)}`,
          onActivate: () =>
            openDialog(this.ctx.ui, def, (a) => {
              if (a === 'open_exit_board') openExitBoard(this.ctx.ui, { station: this.station, decide: (ref) => this.ctx.nav.tryExit(this.station.key, ref, { gate: this.paid() }) });
              else if (a === 'open_line_map') this.ctx.nav.openLineMap(true, this.station.key);
              else if (a === 'open_passport') this.ctx.nav.openPassport();
            }),
        });
      }
    }
    const low = this.ctx.engine.quality === 'low';
    const seed0 = this.station.key.charCodeAt(0) * 211;
    let n = 0;
    const person = (role: 'passenger' | 'tourist') => {
      const seed = seed0 + ++n * 13;
      const c = new Character(outfitFor(role, seed), seed);
      this.scene.add(c);
      return c;
    };
    // walkers: escalator top <-> gates <-> exits
    const exitsXZ = this.slots.filter((s) => s.exit.status === 'open').map((s) => [s.x + s.nx * 1.2, s.z + s.nz * 1.2] as [number, number]);
    const loops: Array<Array<[number, number]>> = [];
    for (let i = 0; i < (low ? 3 : 6); i++) {
      const gz = (GATE_Z[i % (GATE_Z.length - 1)] + GATE_Z[(i % (GATE_Z.length - 1)) + 1]) / 2;
      const ex = exitsXZ[i % Math.max(1, exitsXZ.length)] ?? [50, 0];
      loops.push([
        [10, (i % 2 ? 1 : -1) * 1.45],
        [GATE_X - 2.5, gz],
        [GATE_X + 2.5, gz],
        ex,
        [GATE_X + 2.5, gz],
        [GATE_X - 2.5, gz],
      ]);
    }
    loops.forEach((path, i) => {
      const c = person(i % 3 === 2 ? 'tourist' : 'passenger');
      const leg = i % path.length;
      c.position.set(path[leg][0], 0, path[leg][1]);
      c.activity = 'walk';
      c.speed = 1.15 + (i % 3) * 0.12;
      this.people.push({ c, path, leg: (leg + 1) % path.length });
    });
    // standing: at the ticket machines, waiting by a column
    for (const [x, z, yaw, act] of [
      [60.7, -1.8, -Math.PI / 2, 'idle'],
      [60.7, 1.8, -Math.PI / 2, 'phone'],
      [12, 6.2, -Math.PI / 2, 'phone'],
      [40, 7.6, Math.PI / 2, 'wait'],
    ] as Array<[number, number, number, 'idle' | 'phone' | 'wait']>) {
      if (low && act === 'wait') continue;
      const c = person('passenger');
      c.position.set(x, 0, z);
      c.rotation.y = yaw;
      c.activity = act;
      this.collision.addBox(x, z, 0.5, 0.5);
      this.people.push({ c, leg: 0 });
    }
    // ticket machines
    const tvm = new THREE.MeshStandardMaterial({ color: 0x2f5f86, roughness: 0.5 });
    const screen = new THREE.MeshStandardMaterial({ color: 0x9fd3f5, emissive: 0x5ab0e8, emissiveIntensity: 0.6 });
    const g = new THREE.Group();
    // 东墙有两个出口（z = ±6）：售票机挪到南北两头，别堵在门口
    for (const z of [-12.4, -10.4, 10.4, 12.4]) {
      this.box(tvm, HALL.x1 - 0.5, 0, z, 0.7, 1.9, 1.0);
      this.box(screen, HALL.x1 - 0.87, 1.15, z, 0.02, 0.45, 0.6);
      this.collision.addBox(HALL.x1 - 0.5, z, 0.75, 1.05);
    }
    this.flush(g);
    this.scene.add(g);
    this.sign([{ text: '自动售票 Tickets', size: 90, weight: 700 }], 3.6, 0.5, HALL.x1 - 0.15, 2.7, 0, -Math.PI / 2, '#244a66', [1024, 160]);
  }

  private lights() {
    const s = this.scene;
    s.background = new THREE.Color(0x0f1011);
    s.fog = new THREE.Fog(0x15171a, 40, 140);
    const bounce = new THREE.DirectionalLight(0xffe7c8, 0.54);
    bounce.position.set(3, -2, 5);
    s.add(bounce, bounce.target);
    for (const [x, z] of [
      [2, 0],
      [16, -6],
      [16, 6],
      [32, 0],
      [46, -6],
      [46, 6],
    ]) {
      const l = new THREE.PointLight(z < 0 ? 0xe6efff : 0xffedd7, 25, 22, 1.6);
      l.position.set(x, HALL.h - 0.4, z);
      s.add(l);
    }
    // the platform below glows through the opening
    const below = new THREE.PointLight(0xe8eef2, 18, 10, 1.6);
    below.position.set(2, -3.2, 0);
    s.add(below);
  }

  // ------------------------------------------------------------------ guidance (items 5, 12)
  /** Way out to the exits with a street scene (or any open exit), and down to the trains; G switches. */
  private goals(): GuideGoal[] {
    const key0 = this.ctx.input.isTouch ? t('tap') : t('pressE');
    // within a few metres of the gate line, on the side away from the goal: tap first
    const viaGate = (wantPaid: boolean, text: () => string) => () => {
      const p = this.ctx.player.position;
      const open = this.passages.some((q) => performance.now() < q.until);
      if (this.paid() === wantPaid || Math.abs(p.x - GATE_X) > 3.5 || open) return text();
      return wantPaid ? tr(`进闸：走到闸机通道口，${key0} 刷卡`, `Entry gates: step up to a gate, ${key0} to tap your card`) : tr(`出闸：走到闸机通道口，${key0} 刷卡`, `Exit gates: step up to a gate, ${key0} to tap your card`);
    };
    const open = this.slots.filter((s) => s.exit.status === 'open');
    const scenic = open.filter((s) => s.exit.scene);
    const key = this.ctx.input.isTouch ? t('tap') : t('pressE');
    const exits: GuideGoal[] = (scenic.length ? scenic : open).map((s) => {
      const ref = s.exit.ref;
      const leads = () => L(s.exit.leadsTo).split(/[、/;；,，]/)[0].replace(/\s*[（(].*$/, '').trim().slice(0, 18);
      return {
        id: 'exit-' + ref,
        text: viaGate(false, () =>
          tr(`出站：经闸机前往 ${ref} 出口 · ${leads()}${s.exit.scene ? '（可进入街区）' : ''}`, `Way out: through the gates to exit ${ref} · ${leads()}${s.exit.scene ? ' (street scene)' : ''}`),
        ),
        at: () => ({ x: s.x + s.nx * 1.4, z: s.z + s.nz * 1.4 }),
        near: 2.2,
        arrived: () => tr(`${key} 从 ${ref} 出口出站`, `${key} to leave by exit ${ref}`),
      };
    });
    const trains: GuideGoal = {
      id: 'trains',
      text: viaGate(true, () => tr('进站乘车：经闸机进入付费区，乘下行扶梯到站台', 'To the trains: through the gates, then down the escalator to the platform')),
      at: () => ({ x: ESC.x1 + 0.8, z: -1.45 }),
      near: 1.4,
      arrived: () => tr('站上下行扶梯即可到站台', 'Step onto the down escalator to the platform'),
    };
    return this.params.arrival === 'exit' ? [trains, ...exits] : [...exits, trains];
  }

  // ------------------------------------------------------------------ lifecycle
  enter() {
    if (!this.scene.getObjectByName('lower shaft')) {
      const shaft = new THREE.Group(); shaft.name = 'lower shaft';
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(18, 9), new THREE.MeshStandardMaterial({ color: 0x9b8a78, roughness: 0.92 }));
      floor.rotation.x = -Math.PI / 2; floor.position.set(1, -5.0, 0); shaft.add(floor);
      for (const z of [-3.6, 3.6]) {
        const w = new THREE.Mesh(new THREE.BoxGeometry(18, 5.0, 0.15), new THREE.MeshStandardMaterial({ color: 0xb3a28d, roughness: 0.92 }));
        w.position.set(1, -2.5, z); shaft.add(w);
      }
      const lam = new THREE.PointLight(0xffe2b8, 10, 16, 1.5); lam.position.set(1, -2.0, 0); shaft.add(lam);
      this.scene.add(shaft);
    }
    const { player, ui, interactor, engine } = this.ctx;
    player.collision = this.collision;
    player.bounds = null;
    player.opts.eyeHeight = 1.6;
    player.heightAt = (x, z) => {
      const b = bandAt(x, z);
      if (b && x < ESC.x1 && x > VOID.x0) return b.y(x) - RISE;
      // 洞口范围内但没有对到梯带：贴到最近的梯带高度，避免踩空坠落
      if (x < ESC.x1 && x > VOID.x0 && Math.abs(z) < VOID.z1 + 0.2) {
        for (const bb of BANDS) {
          if (Math.abs(z - (bb.z0 + bb.z1) / 2) < 2.2) return bb.y(Math.min(Math.max(x, VOID.x0), ESC.x1)) - RISE;
        }
        return 0;
      }
      return 0;
    };
    // 扶梯乘车交互：站厅(0) ↔ 下层(−RISE)，3.2 秒沿斜坡走完
    {
      const ride = (down: boolean) => {
        if (this.ride) return;                       // 已在乘梯中：忽略重复触发
        this.ride = {
          from: this.ctx.player.position.clone(),
          to: down
            ? new THREE.Vector3(ESC.x0 + 1.4, -RISE, this.ctx.player.position.z * 0.2)
            : new THREE.Vector3(VOID.x1 + 1.6, 0, this.ctx.player.position.z * 0.2),
          t: 0,
          down,
        };
        ui.toast(down ? '扶梯下行中…' : '扶梯上行中…', 'info', 1500);
      };
      this.items.push({
        id: 'esc-down', kind: 'info',
        position: new THREE.Vector3(VOID.x1 + 1.6, 0, 0), radius: 2.6,
        label: () => '乘扶梯下行',
        onActivate: () => ride(true),
      });
      this.items.push({
        id: 'esc-up', kind: 'info',
        position: new THREE.Vector3(ESC.x0 + 1.6, -RISE, 0), radius: 2.6,
        label: () => '乘扶梯上行',
        onActivate: () => ride(false),
      });
    }
    for (const it of this.items) interactor.add(it);
    const p = this.params;
    if (p.escalator) {
      // Finish the ride at the top landing. Spawning inside the floor opening put the camera
      // under the concourse slab, which read as a huge brown/black wall during the handoff.
      const topX = Math.max(p.escalator.x, VOID.x1 - 0.35);
      player.teleport(topX, p.escalator.z, p.escalator.yaw, p.escalator.pitch);
    }
    else if (p.arrival === 'exit') {
      const s = this.slots.find((sl) => sl.exit.ref === p.exitRef) ?? this.slots[0];
      if (s) player.teleport(s.x + s.nx * 1.6, s.z + s.nz * 1.6, Math.atan2(-s.nx, -s.nz), 0);
      else player.teleport(GATE_X + 6, 0, Math.PI / 2, 0);
    } else player.teleport(9.5, 1.45, -Math.PI / 2, 0);
    ui.showHud(true, 'walk');
    ui.setLocation(this.station.name, { zh: `${this.station.name.zh}站 · 站厅`, en: `${this.station.name.en} · Concourse` });
    engine.setGrade({ saturation: 1.04, contrast: 1.06, vignette: 0.16, tint: [1.0, 1.0, 1.0] });
    engine.setLook({ ...DEFAULT_LOOK, exposure: 1.05 });
    this.guide = new Guide({
      ui,
      scene: this.scene,
      player,
      input: this.ctx.input,
      grid: this.grid,
      // no arrows over the escalator opening
      floorY: (x, z) => (x > VOID.x0 - 0.3 && x < VOID.x1 && Math.abs(z) < VOID.z1 + 0.1 ? null : 0),
      arrows: { size: 0.9, step: 2.2, count: 16 },
    });
    this.guide.setGoals(this.goals());
  }

  update(dt: number, time: number) {
    // 扶梯载人推进（并入主循环）
    if (this.ride) {
      this.ride.t += dt / 3.2;
      const k = Math.min(1, this.ride.t);
      const e = k * k * (3 - 2 * k);
      this.ctx.player.position.lerpVectors(this.ride.from, this.ride.to, e);
      if (k >= 1) {
        this.ctx.ui.toast(this.ride.down ? '已到下层站台' : '已到站厅', 'info', 1500);
        this.ride = null;
      }
    }
    const { player, engine } = this.ctx;
    const band = bandAt(player.position.x, player.position.z);
    const onFlight = !!band && player.position.x < ESC.x1 && player.position.x > VOID.x0;
    if (onFlight && band!.dir) player.position.x += band!.dir * ESC_SPEED * dt;
    player.posture = onFlight && band!.dir ? 'ride' : 'stand';
    for (const s of this.steps) s.tex.offset.x += s.dir * ESC_SPEED * dt * 2.5;
    const prevX = player.position.x;
    player.update(dt);
    this.gateBlock(prevX);
    this.descend(onFlight);
    // gate flaps swing open for passers-by, and for the player after a tap
    const now = performance.now();
    const near = (x: number, z: number, pass: number) =>
      (now < this.passages[pass].until && Math.hypot(x - player.position.x, z - player.position.z) < 2.2) || this.people.some((q) => Math.hypot(x - q.c.position.x, z - q.c.position.z) < 1.4);
    for (const f of this.flaps) {
      const target = near(GATE_X, f.z, f.pass) ? 1 : 0;
      f.open += (target - f.open) * Math.min(1, dt * 6);
      f.obj.position.z = f.z + f.side * 0.37 * f.open;
      f.obj.scale.z = 1 - 0.85 * f.open;
    }
    for (const n of this.npcs) n.update(time, n.position.distanceTo(player.position) < 5 ? player.position : undefined);
    for (const q of this.people) {
      const oldX = q.c.position.x, oldZ = q.c.position.z;
      if (q.path) {
        const [tx, tz] = q.path[q.leg];
        const dx = tx - q.c.position.x, dz = tz - q.c.position.z, d = Math.hypot(dx, dz);
        if (d < 0.3) q.leg = (q.leg + 1) % q.path.length;
        else {
          const step = Math.min(d, q.c.speed * dt);
          q.c.position.x += (dx / d) * step;
          q.c.position.z += (dz / d) * step;
          const yaw = Math.atan2(-dx, -dz);
          let dy = yaw - q.c.rotation.y;
          dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          q.c.rotation.y += dy * Math.min(1, dt * 6);
        }
      }
      // Preserve the configured route speed; Character.speed is also the animation input.
      const routeSpeed = q.c.speed;
      syncWalkMotion(q.c, oldX, oldZ, dt);
      this.crowdAnimation.update(q.c, dt, player.position);
      q.c.speed = routeSpeed;
    }
    const cam = engine.camera.position;
    for (const b of this.beacons) b.update(time, cam);
    this.guide?.update(dt);
  }

  /** Down the escalator / stair: load the platform near the flights, hand over once below the floor. */
  private descend(onFlight: boolean) {
    const p = this.ctx.player.position;
    if (!this.platform && p.x < 16 && Math.abs(p.z) < 7) {
      this.platform = this.ctx.nav.prepare('platform', { station: this.station.key, arrival: 'escalator', direction: this.params.direction ?? 1 });
    }
    const pl = this.platform;
    const band = bandAt(p.x, p.z);
    // only going down: the down escalator or the stair (never the up escalator)
    if (!onFlight || band?.dir === 1 || p.x > HANDOVER_DOWN_X || this.handingOff || !pl || this.ctx.ui.modalOpen) return;
    const player = this.ctx.player;
    if (pl.state === 'failed' || pl.state === 'discarded') {
      // the background load failed: go down the normal way (loading screen), try again later if that fails too
      if (performance.now() < this.retryAt) return;
      this.handingOff = true;
      const params = { station: this.station.key, arrival: 'escalator' as const, direction: this.params.direction ?? 1 };
      this.ctx.nav.platform({ ...params, escalator: { x: p.x, z: p.z, yaw: player.yaw, pitch: player.pitch } }).then((ok) => {
        if (ok || this.left) return;
        this.handingOff = false;
        this.retryAt = performance.now() + 6000;
        this.platform = this.ctx.nav.prepare('platform', params);
      });
      return;
    }
    if (pl.state !== 'ready') return;
    this.handingOff = true;
    this.ctx.nav
      .handoff(pl, {
        blink: false,
        before: () => {
          pl.params.escalator = { x: player.position.x, z: player.position.z, yaw: player.yaw, pitch: player.pitch };
        },
      })
      .then((ok) => {
        if (!ok) this.handingOff = false;
      });
  }

  leave() {
    this.left = true;
    const { player } = this.ctx;
    player.collision = null;
    player.heightAt = () => 0;
    player.posture = 'stand';
    this.guide?.dispose();
    this.guide = null;
    this.ctx.engine.setLook(DEFAULT_LOOK);
  }

  dispose() {
    this.ctx.nav.discard(this.platform);
    for (const b of this.beacons) b.dispose();
    for (const n of this.npcs) n.dispose();
    for (const q of this.people) q.c.dispose();
    for (const s of this.steps) s.tex.dispose();
    disposeObject(this.scene);
    this.scene.clear();
  }
}

export default (ctx: SceneContext) => new ConcourseScene(ctx);
