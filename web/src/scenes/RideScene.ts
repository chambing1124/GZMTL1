import * as THREE from 'three';
import { applyStationPalette, restyleStationNpcs } from '../world/stationStyle';
import type { GameScene, SceneContext, SceneParams, ProgressFn, Prepared, TrainPose } from './types';
import type { LineStation, Memory, Segment } from '../api/types';
import { disposeObject } from '../core/Assets';
import { clamp, rng } from '../core/geo';
import { i18n, t, tBoth, L } from '../core/i18n';
import { h, clear, icon } from '../ui/dom';
import { lineStrip } from '../ui/panels/lineStrip';
import { chime, rollingHum } from '../world/audio';
import { announce, stopAnnouncements } from '../world/announce';
import { textBoard } from '../world/markers';
import { carryCar, takeCar } from './carCarry';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Sky, DUSK_SKY } from '../world/sky';
import { DUSK, DUSK_LOOK, asCurtainWall, bindDuskEnv, isTower, loadDuskEnv, tuneEnv } from '../world/dusk';
import { DEFAULT_LOOK } from '../core/Engine';
import { ACCEL, BRAKE, HANDOFF_DIST, VMAX } from '../world/train';
import { CollisionWorld } from '../core/Collision';
import { Character, outfitFor } from '../world/character';
import { Guide } from '../world/guide';

const TEX = '/assets/textures/surfaces/';
const SIGN = '/assets/textures/signage/';
const EXPLORABLE_HEADERS = new Set(['XL', 'CJC', 'XMK', 'LSLY', 'DSK', 'TYXL']);

// Line 1 A-type car (interior), metres. Doors: 5 per side at 4.6 m spacing, 1.4 m clear width.
const CAR = { len: 22.0, w: 2.84, h: 2.12, doorW: 1.4, doorH: 1.86, doors: [-9.2, -4.6, 0, 4.6, 9.2] };
/** six cars joined by 1.2 m walk-through gangways; the player boards car 3 (index 2), centred at x = 0 */
const GANGWAY = 1.2;
const PITCH = CAR.len + GANGWAY;
const CAR_OFFSETS = [-2, -1, 0, 1, 2, 3].map((k) => k * PITCH);
const GANG_W = 1.3; // clear opening in the end walls
const DWELL = 6; // s standing at the departure platform (line-map rides)
const APPROACH_CALL = 450; // m before the stop: "next stop" announcement
const JUMP_LEAD = 450; // m before the stop where N (next station) puts the train
/**
 * Shortest run, so even between neighbouring stations there is some tunnel between pulling out of one
 * platform (handover at 150 m) and braking into the next (handover 150 m out): ~16 s at cruise.
 */
const MIN_RUN = 650;

type Phase = 'dwell' | 'closing' | 'run' | 'arrived';

/** One segment of the route between two adjacent stations, at distance s0..s1 along the run. */
interface Sub {
  seg: Segment;
  a: LineStation;
  b: LineStation;
  s0: number;
  s1: number;
}

/**
 * Riding Line 1: the player stands in a car; the outside (tunnel, the open-air section between
 * Xilang and Kengkou, station platforms) scrolls past. The train runs non-stop from `from` to `to`
 * (stations in between flash past) and only stops where the player can get off: the explorable
 * station it was sent to. Shortly before that stop the platform scene, prepared in the background,
 * takes over the braking train, so the doors open straight onto the real platform. A non-explorable
 * terminus is the one stop handled here (doors open, then the line map).
 */
export class RideScene implements GameScene<'ride'> {
  readonly id = 'ride' as const;
  readonly scene = new THREE.Scene();
  private outside = new THREE.Group(); // moves with -s
  private tunnel = new THREE.Group();
  private open = new THREE.Group();
  private stationGroup = new THREE.Group();
  private sky: Sky | null = null;
  private subs: Sub[] = [];
  private D = 0; // route length
  private dest!: LineStation;
  private placed = 0; // index into stops of the platform currently in stationGroup
  private phase: Phase = 'dwell';
  private phaseTime = 0;
  private s = 0; // distance along the route
  private v = 0;
  private timeScale = 1;
  private doors: Array<{ obj: THREE.Object3D; x0: number; dir: number }> = [];
  /** walls of the train interior: car ends with gangway openings, gangway sides */
  private carCollision = new CollisionWorld(4);
  private passengers: Character[] = [];
  /** passenger boxes [x, z, w, d], to keep a handed-over player out of them */
  private blocked: Array<[number, number, number, number]> = [];
  private doorOpen = 1;
  private doorTarget = 1;
  private hum: ReturnType<typeof rollingHum> | null = null;
  private layer: HTMLElement | null = null;
  private pisEl: HTMLElement | null = null;
  private trainMarker: HTMLElement | null = null;
  private memoryEl: HTMLElement | null = null;
  private memoryShownFor = -1;
  private activeMemory: Memory | null = null;
  private memoryTimer = 0;
  private arriveTimer = 0;
  private left = false;
  /** between enter() and leave(): surface changes may switch the render look */
  private live = false;
  private stripEl: HTMLElement | null = null;
  private stripAt = -1;
  private headerCache = new Map<string, THREE.Texture>();
  private params!: SceneParams['ride'];
  private dir: 1 | -1 = 1;
  private stops: LineStation[] = [];
  private interiorLights: THREE.Object3D[] = [];
  private tunnelLights: THREE.PointLight[] = [];
  private offRefresh: (() => void) | null = null;
  private offKey: (() => void) | null = null;
  /** destination platform, loading in the background from the moment the ride starts */
  private prep: Prepared<'platform' | 'stationworld'> | null = null;
  /** Xilang keeps its original platform/concourse route; the other five use StationWorld. */
  private get useWorld() { return this.dest.explorable && this.dest.key !== 'XL'; }
  private carGroup: THREE.Group | null = null;
  private handingOff = false;
  /** 玩家按 E 下车：只有这一刻才交接场景 */
  private exiting = false;
  private approachCalled = false;
  private jumping = false;
  private jumpPending = false;
  private jumpBtn: HTMLElement | null = null;
  /** N pressed too close to the stop to cut ahead: the platform scene closes the doors right after stopping */
  private jumpQueued = false;
  private guide: Guide | null = null;
  private stationToken = 0;
  /**
   * Side of the car the destination platform is on: -1 = -Z, left of travel, as on both kit tracks (S runs
   * +X with the platform at -Z, N runs -X with it at +Z); +1 when the destination is an explorable terminus
   * reached on its single, opposite-running track (westbound into XL). Departure and passed platforms are
   * always on the left. The player's pose is carried in left-of-travel terms, so no handover mirrors.
   */
  private plat: 1 | -1 = -1;
  /** real time the train stopped without a handover, and when a failed fallback may be retried */
  private stoppedAt = 0;
  private retryAt = 0;

  constructor(private readonly ctx: SceneContext) {}

  async load(p: SceneParams['ride'], progress: ProgressFn) {
    this.params = p;
    const line = this.ctx.line;
    const st = [...line.stations].sort((a, b) => a.order - b.order);
    const from = st.find((s) => s.key === p.from) ?? st[0];
    const to = st.find((s) => s.key === p.to) ?? st[Math.min(st.length - 1, from.order + 1)];
    this.dir = to.order >= from.order ? 1 : -1;
    const path = this.dir > 0 ? st.slice(from.order, to.order + 1) : st.slice(to.order, from.order + 1).reverse();
    this.stops = path;
    this.dest = path[path.length - 1];
    const lastOrder = st.length - 1;
    const ownTrack = this.dir > 0 ? this.dest.order < lastOrder : this.dest.order > 0;
    this.plat = this.dest.explorable && !ownTrack ? 1 : -1;
    // each segment keeps the length it had as a stopping leg (cruise part of a compressed run time)
    let acc = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      const seg = line.segments.find((s) => (s.from === a.key && s.to === b.key) || (s.from === b.key && s.to === a.key)) ?? { from: a.key, to: b.key, km: 1, runSec: 120, surface: 'tunnel' as const };
      const T = clamp(seg.runSec / 5.5, 16, 34);
      const ta = Math.min(T * 0.32, 10);
      const len = VMAX * (T - ta);
      this.subs.push({ seg, a, b, s0: acc, s1: acc + len });
      acc += len;
    }
    if (acc < MIN_RUN && acc > 0) {
      const k = MIN_RUN / acc;
      for (const sb of this.subs) {
        sb.s0 *= k;
        sb.s1 *= k;
      }
      acc = MIN_RUN;
    }
    this.D = Math.max(acc, MIN_RUN);
    progress(0.2);
    await this.buildInterior();
    progress(0.55);
    await this.buildTunnel();
    await this.buildOpenAir();
    progress(0.8);
    this.scene.add(this.outside);
    this.outside.add(this.tunnel, this.open, this.stationGroup);
    this.scene.background = new THREE.Color(0x0c0d0e);
    await this.placeStation(this.stops[0], 0);
    this.placed = 0;
    this.applySurface(this.surfaceAt(p.handoff ? Math.min(p.handoff.travelled, this.D) : 0));
    progress(1);
  }

  private subAt(s: number): number {
    for (let i = 0; i < this.subs.length; i++) if (s < this.subs[i].s1) return i;
    return Math.max(0, this.subs.length - 1);
  }

  /** Tunnel or open air at distance s ('portal' segments change over 35% of the way from the ground end). */
  private surfaceAt(s: number): Segment['surface'] {
    const sb = this.subs[this.subAt(s)];
    if (!sb) return 'tunnel';
    if (sb.seg.surface !== 'portal') return sb.seg.surface;
    const f = (s - sb.s0) / Math.max(1, sb.s1 - sb.s0);
    const groundFirst = sb.a.level === 'ground' || (sb.b.level !== 'ground' && this.dir > 0);
    return groundFirst ? (f < 0.35 ? 'ground' : 'tunnel') : f < 0.65 ? 'tunnel' : 'ground';
  }

  // ------------------------------------------------------------------ car interior
  private async buildInterior() {
    const g = new THREE.Group();
    g.name = 'car'; this.carGroup = g;
    const { assets } = this.ctx;
    const wallM = new THREE.MeshStandardMaterial({ color: 0xdedcd6, roughness: 0.55 });
    const floorTex = await assets.texture(TEX + 'T_Floor_Granite600.png', { repeat: [CAR.len / 1.2, CAR.w / 1.2] }).catch(() => null);
    const floorM = new THREE.MeshStandardMaterial({ color: 0x6e7174, roughness: 0.85, map: floorTex ?? undefined });
    const steel = new THREE.MeshStandardMaterial({ color: 0xc9ccce, roughness: 0.28, metalness: 0.92 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2b2d2f, roughness: 0.7 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x9aa6a8, roughness: 0.05, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
    const lightM = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf4f8fa, emissiveIntensity: 2.2, roughness: 0.4 });
    const hw = CAR.w / 2;
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, name = '') => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      if (name) mesh.name = name;
      g.add(mesh);
      return mesh;
    };
    // floor, ceiling (with a curved-look cove made of two tilted panels)
    add(new THREE.BoxGeometry(CAR.len, 0.05, CAR.w), floorM, 0, -0.025, 0);
    add(new THREE.BoxGeometry(CAR.len, 0.04, CAR.w * 0.5), wallM, 0, CAR.h + 0.06, 0);
    for (const s of [-1, 1]) {
      const cove = add(new THREE.BoxGeometry(CAR.len, 0.04, 0.82), wallM, 0, CAR.h - 0.1, s * (hw - 0.38));
      cove.rotation.x = s * 0.42;
      const strip = add(new THREE.BoxGeometry(CAR.len - 0.6, 0.03, 0.16), lightM, 0, CAR.h + 0.02, s * 0.58);
      this.interiorLights.push(strip);
    }
    // side walls with door openings and windows between doors
    const doorXs = CAR.doors;
    const winY0 = 0.92, winY1 = 1.82;
    for (const s of [-1, 1]) {
      const z = s * hw;
      let x = -CAR.len / 2;
      const bounds = [...doorXs.map((d) => [d - CAR.doorW / 2, d + CAR.doorW / 2]), [CAR.len / 2, CAR.len / 2]];
      for (const [d0, d1] of bounds) {
        const wlen = d0 - x;
        if (wlen > 0.05) {
          const cx = x + wlen / 2;
          // below window, above window, pillars at both ends, glass in between
          add(new THREE.BoxGeometry(wlen, winY0, 0.06), wallM, cx, winY0 / 2, z);
          add(new THREE.BoxGeometry(wlen, CAR.h - winY1, 0.06), wallM, cx, (CAR.h + winY1) / 2, z);
          const pil = 0.32;
          add(new THREE.BoxGeometry(pil, winY1 - winY0, 0.06), wallM, x + pil / 2, (winY0 + winY1) / 2, z);
          add(new THREE.BoxGeometry(pil, winY1 - winY0, 0.06), wallM, d0 - pil / 2, (winY0 + winY1) / 2, z);
          if (wlen > pil * 2 + 0.2) {
            add(new THREE.BoxGeometry(wlen - pil * 2, winY1 - winY0, 0.012), glass, cx, (winY0 + winY1) / 2, z);
            add(new THREE.BoxGeometry(wlen - pil * 2, 0.04, 0.09), dark, cx, winY0, z);
          }
          // longitudinal stainless bench
          if (wlen > 2) {
            const seat = add(new THREE.BoxGeometry(wlen - 0.5, 0.06, 0.44), steel, cx, 0.45, z - s * 0.3);
            seat.castShadow = false;
            add(new THREE.BoxGeometry(wlen - 0.5, 0.42, 0.04), steel, cx, 0.68, z - s * 0.06).rotation.x = s * 0.12;
            add(new THREE.BoxGeometry(wlen - 0.5, 0.4, 0.04), dark, cx, 0.22, z - s * 0.46);
            // seat dividers
            const n = Math.max(2, Math.round((wlen - 0.5) / 0.46));
            for (let k = 1; k < n; k++) {
              if (k % 3 !== 0) continue;
              add(new THREE.BoxGeometry(0.03, 0.22, 0.4), steel, cx - (wlen - 0.5) / 2 + ((wlen - 0.5) / n) * k, 0.58, z - s * 0.3);
            }
          }
        }
        if (d1 > d0 && d1 < CAR.len / 2) {
          // door leaves (two), header, LED line map strip above the door
          const dc = (d0 + d1) / 2;
          for (const dirx of [-1, 1]) {
            const leaf = new THREE.Group();
            const frame = new THREE.Mesh(new THREE.BoxGeometry(CAR.doorW / 2, CAR.doorH, 0.05), new THREE.MeshStandardMaterial({ color: 0xcfd2d2, roughness: 0.35, metalness: 0.6 }));
            const win = new THREE.Mesh(new THREE.BoxGeometry(CAR.doorW / 2 - 0.16, 0.95, 0.06), glass);
            win.position.y = 0.28;
            leaf.add(frame, win);
            leaf.position.set(dc + (dirx * CAR.doorW) / 4, CAR.doorH / 2, z);
            g.add(leaf);
            this.doors.push({ obj: leaf, x0: leaf.position.x, dir: dirx });
          }
          add(new THREE.BoxGeometry(d1 - d0 + 0.2, CAR.h - CAR.doorH, 0.06), wallM, dc, (CAR.h + CAR.doorH) / 2, z);
          const tex = await this.headerTexture(this.stops[this.stops.length - 1]?.key ?? 'DSK', s);
          const strip = add(new THREE.PlaneGeometry(1.5, 0.19), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.6, roughness: 0.5 }), dc, CAR.doorH + 0.13, z - s * 0.035);
          strip.rotation.y = s > 0 ? Math.PI : 0;
          // vertical grab poles beside the doors
          for (const px of [d0 - 0.12, d1 + 0.12]) add(new THREE.CylinderGeometry(0.018, 0.018, CAR.h, 10), steel, px, CAR.h / 2, z - s * 0.32);
        }
        x = d1;
      }
    }
    // overhead longitudinal grab rails + a few centre poles
    for (const s of [-1, 1]) {
      const r = add(new THREE.CylinderGeometry(0.016, 0.016, CAR.len - 1, 8), steel, 0, 1.9, s * 0.72);
      r.rotation.z = Math.PI / 2;
    }
    for (const x of [-6.9, -2.3, 2.3, 6.9]) add(new THREE.CylinderGeometry(0.02, 0.02, CAR.h, 10), steel, x, CAR.h / 2, 0);
    // end walls with gangway openings (dim view into the next car)
    for (const s of [-1, 1]) {
      const x = s * CAR.len / 2;
      add(new THREE.BoxGeometry(0.06, CAR.h, (CAR.w - 1.3) / 2), wallM, x, CAR.h / 2, -(CAR.w + 1.3) / 4);
      add(new THREE.BoxGeometry(0.06, CAR.h, (CAR.w - 1.3) / 2), wallM, x, CAR.h / 2, (CAR.w + 1.3) / 4);
      add(new THREE.BoxGeometry(0.06, CAR.h - 1.95, 1.3), wallM, x, (CAR.h + 1.95) / 2, 0);
    }
    // interior light: soft fill + two rows of point lights
    const fill = new THREE.HemisphereLight(0xf2f5f7, 0x6a6762, 0.75);
    g.add(fill);
    for (const x of [-7.5, 0, 7.5]) {
      const pl = new THREE.PointLight(0xf3f7fa, 7, 9, 1.4);
      pl.position.set(x, CAR.h - 0.15, 0);
      g.add(pl);
    }
    this.scene.add(g);
    this.buildTrain(g, wallM, dark, steel);
    this.addPassengers();
  }

  /**
   * The rest of the train: the other five cars as one merged mesh per material (their door leaves stay
   * separate so they open with the rest), gangways between all cars, one light in each neighbouring car,
   * and the walls the player bumps into (car ends around the gangway openings, gangway sides).
   */
  private buildTrain(car: THREE.Group, wallM: THREE.Material, dark: THREE.Material, steel: THREE.Material) {
    car.updateMatrixWorld(true);
    const leafSet = new Set(this.doors.map((d) => d.obj));
    const underLeaf = (o: THREE.Object3D) => {
      for (let p: THREE.Object3D | null = o; p && p !== car; p = p.parent) if (leafSet.has(p)) return true;
      return false;
    };
    const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const m4 = new THREE.Matrix4();
    car.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || underLeaf(mesh)) return;
      const local = mesh.matrixWorld.clone().premultiply(m4.copy(car.matrixWorld).invert());
      for (const off of CAR_OFFSETS) {
        if (off === 0) continue;
        const gg = mesh.geometry.clone().applyMatrix4(local).translate(off, 0, 0);
        const mat = mesh.material as THREE.Material;
        (byMat.get(mat) ?? byMat.set(mat, []).get(mat)!).push(gg.index ? gg.toNonIndexed() : gg);
      }
    });
    const others = new THREE.Group();
    others.name = 'train_other_cars';
    for (const [mat, geos] of byMat) {
      // attribute sets must match to merge: keep position / normal / uv
      for (const gg of geos) for (const k of Object.keys(gg.attributes)) if (!['position', 'normal', 'uv'].includes(k)) gg.deleteAttribute(k);
      const withUv = geos.filter((gg) => gg.attributes.uv), noUv = geos.filter((gg) => !gg.attributes.uv);
      for (const set of [withUv, noUv]) {
        if (!set.length) continue;
        const merged = mergeGeometries(set, false);
        if (merged) others.add(new THREE.Mesh(merged, mat));
      }
    }
    // door leaves of the other cars: all leaves sliding the same way move together, so one merged mesh
    // per (direction, material) is enough (4 draw calls for 50 leaves)
    const leafGeo = new Map<string, { dir: number; mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
    for (const d of [...this.doors]) {
      d.obj.updateMatrixWorld(true);
      d.obj.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const local = mesh.matrixWorld.clone().premultiply(m4.copy(car.matrixWorld).invert());
        const mat = mesh.material as THREE.Material;
        const key = d.dir + ':' + mat.uuid;
        const e = leafGeo.get(key) ?? leafGeo.set(key, { dir: d.dir, mat, geos: [] }).get(key)!;
        for (const off of CAR_OFFSETS) {
          if (off === 0) continue;
          const gg = mesh.geometry.clone().applyMatrix4(local).translate(off, 0, 0);
          e.geos.push(gg.index ? gg.toNonIndexed() : gg);
        }
      });
    }
    for (const e of leafGeo.values()) {
      const merged = mergeGeometries(e.geos, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, e.mat);
      others.add(mesh);
      this.doors.push({ obj: mesh, x0: 0, dir: e.dir });
    }
    // gangways: dark bellows tube with a floor plate and ribs
    const bellows = new THREE.MeshStandardMaterial({ color: 0xc3dde2, roughness: 0.2, metalness: 0.05, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
    const bellowsSolid = new THREE.MeshStandardMaterial({ color: 0x8f9294, roughness: 0.85 });
    for (let i = 0; i < CAR_OFFSETS.length - 1; i++) {
      const x = CAR_OFFSETS[i] + CAR.len / 2 + GANGWAY / 2;
      const part = (geo: THREE.BufferGeometry, m: THREE.Material, y: number, z: number) => {
        const mesh = new THREE.Mesh(geo, m);
        mesh.position.set(x, y, z);
        others.add(mesh);
        return mesh;
      };
      part(new THREE.BoxGeometry(GANGWAY + 0.1, 0.05, GANG_W + 0.1), dark, -0.02, 0);
      // 两侧必须封死（否则从缝里能直接看到车外）；用不透光的深色风挡布，和车内同色
      for (const sz of [-1, 1]) part(new THREE.BoxGeometry(GANGWAY + 0.1, 1.95, 0.05), bellowsSolid, 0.975, sz * (GANG_W / 2));
      part(new THREE.BoxGeometry(GANGWAY + 0.1, 0.05, GANG_W + 0.1), bellowsSolid, 1.95, 0);
      // gangway ceiling：补上两节车厢顶板之间那道缝（抬头不再直接看到外面）
      part(new THREE.BoxGeometry(GANGWAY + 0.24, 0.06, CAR.w + 0.16), wallM, CAR.h + 0.06, 0);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(GANGWAY + 0.1, 0.02, GANG_W - 0.12), new THREE.MeshBasicMaterial({ color: 0xffe7bf }));
      glow.position.set(x, 0.03, 0); others.add(glow);
      for (const xx of [x - GANGWAY / 2, x + GANGWAY / 2]) {
        part(new THREE.BoxGeometry(0.08, 1.95, 0.08), steel, 0.98, -GANG_W / 2);
        part(new THREE.BoxGeometry(0.08, 1.95, 0.08), steel, 0.98, GANG_W / 2);
      }
      // 风挡肋条改成上下两条横梁：原来是一整块 1.96m 高的钢板横在贯通道里，
      // 从车内看就是一块挡住的"色块"，人也过不去
      for (let k = 0; k < 4; k++) {
        const rx = x - GANGWAY / 2 + 0.15 + k * 0.3;
        const barTop = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, GANG_W + 0.14), steel);
        barTop.position.set(rx, 1.86, 0); others.add(barTop);
        const barBot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, GANG_W + 0.14), steel);
        barBot.position.set(rx, 0.06, 0); others.add(barBot);
      }
    }
    // a light in each neighbouring car; the far cars glow from their light strips and the fill
    for (const off of CAR_OFFSETS) {
      const pl = new THREE.PointLight(0xf3f7fa, 5.5, 11, 1.4);
      pl.position.set(off, CAR.h - 0.15, 0);
      others.add(pl);
    }
    // 整列编组挂到玩家所在车厢上：这样车厢之间的贯通道后面是下一节车厢，
    // 而不是车站/轨道（只带一节车时，贯通口会直接看穿到外面）
    car.add(others);
    void wallM;
    // collision: car ends around the gangway openings (solid at the two ends of the train), gangway sides
    const hw = CAR.w / 2;
    const col = this.carCollision;
    CAR_OFFSETS.forEach((off, i) => {
      for (const s of [-1, 1]) {
        const x = off + (s * CAR.len) / 2;
        const outer = (s < 0 && i === 0) || (s > 0 && i === CAR_OFFSETS.length - 1);
        if (outer) col.addSegment(x, -hw, x, hw);
        else {
          col.addSegment(x, -hw, x, -GANG_W / 2);
          col.addSegment(x, GANG_W / 2, x, hw);
        }
      }
      if (i < CAR_OFFSETS.length - 1) {
        const x0 = off + CAR.len / 2, x1 = x0 + GANGWAY;
        col.addSegment(x0, -GANG_W / 2, x1, -GANG_W / 2);
        col.addSegment(x0, GANG_W / 2, x1, GANG_W / 2);
      }
    });
  }

  /**
   * Passengers in the player's car and its neighbours: seated on the longitudinal benches, a few
   * standing in the aisle holding the grab rails. The aisle beside the boarding door stays clear.
   */
  private addPassengers() {
    const seed0 = (this.stops[0]?.order ?? 0) * 101 + (this.dest?.order ?? 0) * 7;
    let n = 0;
    const r = (() => {
      let x = seed0 * 9301 + 49297;
      return () => ((x = (x * 9301 + 49297) % 233280) / 233280);
    })();
    const low = this.ctx.engine.quality === 'low';
    const hw = CAR.w / 2;
    // bench runs between the doors (as built in buildInterior)
    const runs: Array<[number, number]> = [];
    let x = -CAR.len / 2;
    for (const d of CAR.doors) {
      const a = x, b = d - CAR.doorW / 2;
      if (b - a > 2) runs.push([a + 0.25, b - 0.25]);
      x = d + CAR.doorW / 2;
    }
    if (CAR.len / 2 - x > 2) runs.push([x + 0.25, CAR.len / 2 - 0.25]);
    const person = (activity: 'sit' | 'ride' | 'hold' | 'phone' | 'wait') => {
      const seed = seed0 + ++n * 23;
      const ch = new Character(outfitFor(r() < 0.2 ? 'tourist' : 'passenger', seed), seed);
      ch.activity = activity;
      this.passengers.push(ch);
      this.scene.add(ch);
      return ch;
    };
    for (const off of [-PITCH, 0, PITCH]) {
      for (const s of [-1, 1])
        for (const [a, b] of runs) {
          const seats = Math.floor((b - a) / 0.46);
          for (let k = 0; k < seats; k++) {
            if (r() > (low ? 0.2 : 0.38)) continue;
            const sx = off + a + 0.23 + k * 0.46;
            if (off === 0 && Math.abs(sx - 2.0) < 1.2 && s > 0) continue; // the boarding spot
            const ch = person(r() < 0.3 ? 'phone' : 'sit');
            if (ch.activity === 'phone') ch.activity = 'sit';
            // seat at y 0.45 along the wall, facing the aisle; knees reach |z| 0.62, the aisle stays 1.24 m
            ch.position.set(sx, 0, s * (hw - 0.42));
            ch.rotation.y = s > 0 ? 0 : Math.PI;
            this.carCollision.addBox(sx, s * (hw - 0.5), 0.45, 0.6);
            this.blocked.push([sx, s * (hw - 0.5), 0.45, 0.6]);
          }
        }
      // standing riders holding the overhead rails, to one side of the aisle so there is always 0.8 m past them
      for (let k = 0; k < (low ? 1 : 3); k++) {
        const sx = off + (r() - 0.5) * (CAR.len - 4);
        if (off === 0 && Math.abs(sx - 2.0) < 2.5) continue;
        // never two riders side by side: that would close the aisle
        if (this.blocked.some(([bx, bz]) => Math.abs(bz) < 0.5 && Math.abs(bx - sx) < 1.2)) continue;
        const sz = (r() < 0.5 ? -1 : 1) * 0.42;
        const ch = person(r() < 0.35 ? 'phone' : 'hold');
        ch.position.set(sx, 0, sz);
        ch.rotation.y = r() < 0.5 ? Math.PI / 2 : -Math.PI / 2;
        this.carCollision.addBox(sx, sz, 0.36, 0.36);
        this.blocked.push([sx, sz, 0.36, 0.36]);
      }
    }
  }

  /** Door-top route strip: real PSD header texture for explorable stations, generated otherwise. */
  private async headerTexture(key: string, side: number): Promise<THREE.Texture> {
    const k = `${key}_${side}`;
    const c = this.headerCache.get(k);
    if (c) return c;
    let tex: THREE.Texture;
    if (EXPLORABLE_HEADERS.has(key)) {
      tex = await this.ctx.assets.texture(`${SIGN}T_PSD_Header_${key}_${this.dir > 0 ? 'A' : 'B'}.png`, { wrap: false }).catch(() => textBoard([{ text: '1号线 Line 1', size: 80 }], 1024, 128));
    } else {
      const st = this.ctx.line.stations.find((s) => s.key === key);
      tex = textBoard([{ text: `${st?.name.zh ?? key}  ${st?.name.en ?? ''}`, size: 70 }], 1024, 128, '#2c2f32');
    }
    (tex.userData as { shared?: boolean }).shared = true; // reused by every placement; freed in dispose()
    this.headerCache.set(k, tex);
    return tex;
  }

  // ------------------------------------------------------------------ outside: tunnel
  private async buildTunnel() {
    const { assets } = this.ctx;
    const conc = await assets.texture(TEX + 'T_Concrete_Viaduct.png', { repeat: [6, 2] }).catch(() => null);
    const wallM = new THREE.MeshStandardMaterial({ color: 0x5d5b57, roughness: 0.95, map: conc ?? undefined, side: THREE.BackSide });
    const bedM = new THREE.MeshStandardMaterial({ color: 0x4a4946, roughness: 1 });
    const railM = new THREE.MeshStandardMaterial({ color: 0x9a9894, roughness: 0.3, metalness: 0.9 });
    const lampM = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d8, emissiveIntensity: 3.5 });
    const cableM = new THREE.MeshStandardMaterial({ color: 0x232323, roughness: 0.8 });
    const SEG = 60;
    for (let i = -3; i <= 4; i++) {
      const seg = new THREE.Group();
      seg.position.x = i * SEG;
      // shield tunnel (5.4 m inner diameter), centre 1.4 m above car floor
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.7, SEG, 24, 1, true), wallM);
      tube.rotation.z = Math.PI / 2;
      tube.position.y = 1.1;
      seg.add(tube);
      // segment rings every 1.5 m (subtle) - use a few ribs for parallax
      for (let r = 0; r < SEG; r += 6) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(2.66, 0.035, 4, 24), cableM);
        rib.rotation.y = Math.PI / 2;
        rib.position.set(-SEG / 2 + r, 1.1, 0);
        seg.add(rib);
      }
      const bed = new THREE.Mesh(new THREE.BoxGeometry(SEG, 0.3, 4.4), bedM);
      bed.position.y = -1.3;
      seg.add(bed);
      for (const z of [-0.72, 0.72]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(SEG, 0.15, 0.07), railM);
        rail.position.set(0, -1.08, z);
        seg.add(rail);
      }
      // cable trays both sides
      for (const z of [-2.35, 2.35])
        for (const y of [0.0, 0.3, 0.6]) {
          const c = new THREE.Mesh(new THREE.BoxGeometry(SEG, 0.05, 0.12), cableM);
          c.position.set(0, y, z);
          seg.add(c);
        }
      // rigid overhead conductor
      const oc = new THREE.Mesh(new THREE.BoxGeometry(SEG, 0.12, 0.1), railM);
      oc.position.set(0, CAR.h + 1.45, 0);
      seg.add(oc);
      // tunnel lamps every 15 m on the far wall (window side alternates)
      for (let l = 0; l < SEG; l += 15)
        for (const z of [-2.4, 2.4]) {
          const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.08), lampM);
          lamp.position.set(-SEG / 2 + l + 3, 1.6, z);
          seg.add(lamp);
        }
      this.tunnel.add(seg);
    }
    // two warm lights that sweep past to put moving light in the car
    for (let i = 0; i < 2; i++) {
      const pl = new THREE.PointLight(0xffe7c4, 6, 7, 1.6);
      pl.position.set(i * 30, 1.6, 2.3);
      this.scene.add(pl);
      this.tunnelLights.push(pl);
    }
  }

  // ------------------------------------------------------------------ outside: the open-air section
  private async buildOpenAir() {
    const { assets, engine } = this.ctx;
    const grass = await assets.texture(TEX + 'T_Ground_Grass.png', { repeat: [100, 30] }).catch(() => null);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 180), tuneEnv(new THREE.MeshStandardMaterial({ color: 0xbfc4b4, roughness: DUSK.rough.vegetation, map: grass ?? undefined }), DUSK.env.vegetation));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -1.32;
    this.open.add(ground);
    const ballast = await assets.texture(TEX + 'T_Concrete_Trackbed.png', { repeat: [120, 2] }).catch(() => null);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(600, 0.3, 9), new THREE.MeshStandardMaterial({ color: 0x8f8a82, roughness: 1, map: ballast ?? undefined }));
    bed.position.y = -1.2;
    this.open.add(bed);
    const r = rng(7);
    const mast = new THREE.MeshStandardMaterial({ color: 0x7b7e80, roughness: 0.5, metalness: 0.6 });
    const fence = new THREE.MeshStandardMaterial({ color: 0x6f7470, roughness: 0.8 });
    for (let x = -300; x < 300; x += 50) {
      for (const z of [-3.6, 3.6]) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.25, 7.2, 0.25), mast);
        m.position.set(x, 2.3, z);
        this.open.add(m);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 3.2), mast);
        arm.position.set(x, 5.4, z * 0.6);
        this.open.add(arm);
      }
    }
    for (const z of [-7, 7]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(600, 1.8, 0.05), fence);
      f.position.set(0, -0.4, z);
      this.open.add(f);
    }
    // two parallax layers of low/mid-rise buildings typical of Fangcun. Shared materials (one per facade,
    // one curtain wall for towers) and one merged mesh per material: 4 draw calls instead of 70.
    const facades = await Promise.all(['T_Fac_OldRes', 'T_Fac_ResTile', 'T_Fac_Concrete'].map((n) => assets.texture(TEX + n + '.png').catch(() => null)));
    const glassTex = await assets.texture(TEX + 'T_Fac_Glass.png').catch(() => null);
    const glassRough = await assets.texture(TEX + 'T_Fac_Glass_Rough.png', { srgb: false }).catch(() => null);
    for (const tx of [...facades, glassTex, glassRough]) if (tx) (tx.userData as { shared?: boolean }).shared = true;
    const wallMats = facades.map((tex) => tuneEnv(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: DUSK.rough.concrete, map: tex ?? undefined }), DUSK.env.concrete));
    const towerMat = asCurtainWall(new THREE.MeshStandardMaterial({ map: glassTex ?? undefined, roughnessMap: glassRough ?? undefined }));
    const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
    for (let i = 0; i < 70; i++) {
      const side = r() < 0.5 ? -1 : 1;
      const w = 10 + r() * 22, d = 10 + r() * 14, hh = 9 + r() * (r() < 0.2 ? 60 : 24);
      const fi = Math.floor(r() * facades.length);
      const g = facadeBox(w, hh, d);
      g.translate(-300 + r() * 600, -1.3 + hh / 2, side * (24 + r() * 70));
      const m = isTower('', hh) ? towerMat : wallMats[fi];
      (byMat.get(m) ?? byMat.set(m, []).get(m)!).push(g);
    }
    for (const [m, geos] of byMat) this.open.add(new THREE.Mesh(mergeGeometries(geos, false), m));
    const treeM = tuneEnv(new THREE.MeshStandardMaterial({ color: 0x4f7a3c, roughness: 0.85 }), DUSK.env.vegetation);
    const trees: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 60; i++) {
      const g = new THREE.IcosahedronGeometry(2 + r() * 2, 1);
      g.translate(-300 + r() * 600, 1.5, (r() < 0.5 ? -1 : 1) * (10 + r() * 12));
      trees.push(g);
    }
    this.open.add(new THREE.Mesh(mergeGeometries(trees, false), treeM));
    this.sky = new Sky(DUSK_SKY, engine.preset.shadowMapSize);
    this.sky.sun.castShadow = false;
    // place the light on the dusk sun direction (otherwise it stays at the DirectionalLight default, straight overhead)
    this.sky.follow(new THREE.Vector3());
    this.open.add(this.sky.dome);
    this.scene.add(this.sky.sun, this.sky.hemi);
    // dusk reflections only on the open-air set (bound per material): the car interior keeps its own lighting
    if (this.subs.some((sb) => sb.seg.surface !== 'tunnel')) {
      const env = await loadDuskEnv(engine.renderer).catch(() => null);
      if (env) bindDuskEnv(this.open, env);
    }
  }

  private applySurface(surface: Segment['surface']) {
    const openAir = surface === 'ground';
    this.open.visible = openAir;
    this.tunnel.visible = !openAir;
    if (this.sky) {
      this.sky.sun.visible = openAir;
      this.sky.hemi.visible = openAir;
    }
    // distance fog outside: clear up close, the far rows of buildings soften into the dusk horizon
    this.scene.fog = openAir ? new THREE.Fog(DUSK_SKY.horizon, DUSK_SKY.fogNear * 0.6, DUSK_SKY.fogFar * 0.75) : new THREE.Fog(0x0b0c0d, 15, 70);
    this.scene.background = new THREE.Color(openAir ? DUSK_SKY.horizon : 0x0c0d0e);
    for (const l of this.tunnelLights) l.visible = !openAir;
    if (this.live) this.applyLook(openAir);
  }

  /** Dusk look on the open-air stretch, the original ride look in the tunnel. */
  private applyLook(openAir: boolean) {
    const { engine } = this.ctx;
    if (openAir) {
      engine.setGrade(DUSK.grade);
      // no bloom from inside the car: the ceiling light strips would flare across the frame
      engine.setLook({ ...DUSK_LOOK, bloom: null });
    } else {
      engine.setGrade({ saturation: 1.06, contrast: 1.08, vignette: 0.2, tint: [0.995, 1.0, 1.0] });
      engine.setLook(DEFAULT_LOOK);
    }
  }

  // ------------------------------------------------------------------ station alongside
  private async placeStation(st: LineStation, atS: number, side: 1 | -1 = -1) {
    // built off-line and swapped in at the end: placements can overlap (the run loop and jump() both place)
    const token = ++this.stationToken;
    const g = new THREE.Group();
    const ground = st.level === 'ground';
    const L0 = 140;
    // island platform beside the train on the side the real station has it (this.plat, see load()),
    // floor level with the car floor; signs face the train
    const k = side;
    const face = k > 0 ? Math.PI : 0;
    const pz = k * (CAR.w / 2 + 0.12 + 6);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(L0, 0.2, 12), new THREE.MeshStandardMaterial({ color: 0xb9b5ad, roughness: 0.5 }));
    floor.position.set(0, -0.1, pz);
    g.add(floor);
    const psdZ = k * (CAR.w / 2 + 0.16);
    const glass = new THREE.MeshStandardMaterial({ color: 0xa8b2b4, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.25, depthWrite: false });
    const frame = new THREE.MeshStandardMaterial({ color: 0x8e9496, roughness: 0.35, metalness: 0.7 });
    if (!ground) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(L0, 2.2, 0.03), glass);
      panel.position.set(0, 1.1, psdZ);
      g.add(panel);
      const hdrTex = await this.headerTexture(st.key, 1);
      for (let x = -L0 / 2 + 3; x < L0 / 2; x += 4.6) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.6, 0.12), frame);
        post.position.set(x, 1.3, psdZ);
        g.add(post);
        const hdr = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 0.35), new THREE.MeshStandardMaterial({ map: hdrTex, emissive: 0xffffff, emissiveMap: hdrTex, emissiveIntensity: 0.55 }));
        hdr.position.set(x + 2.3, 2.42, psdZ - k * 0.05);
        hdr.rotation.y = face;
        g.add(hdr);
      }
      const ceil = new THREE.Mesh(new THREE.BoxGeometry(L0, 0.1, 16), new THREE.MeshStandardMaterial({ color: 0x8e9194, roughness: 0.6 }));
      ceil.position.set(0, 3.5, pz);
      g.add(ceil);
      for (let x = -L0 / 2 + 2; x < L0 / 2; x += 6) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(4, 0.04, 0.2), new THREE.MeshStandardMaterial({ emissive: 0xf4f8fa, emissiveIntensity: 3 }));
        lamp.position.set(x, 3.44, pz - k * 2);
        g.add(lamp);
      }
      for (let x = -L0 / 2 + 6; x < L0 / 2; x += 9) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 3.5, 16), new THREE.MeshStandardMaterial({ color: 0xd6d3cc, roughness: 0.35 }));
        col.position.set(x, 1.75, pz + k * 1.3);
        g.add(col);
      }
      const back = new THREE.Mesh(new THREE.BoxGeometry(L0, 4, 0.2), new THREE.MeshStandardMaterial({ color: 0x6b6e70, roughness: 0.7 }));
      back.position.set(0, 2, pz + k * 6.5);
      g.add(back);
      const nameTex = textBoard([{ text: st.name.zh, size: 120, weight: 700 }, { text: st.name.en, size: 52, color: '#a6a9a8' }], 1024, 300);
      for (let x = -L0 / 2 + 15; x < L0 / 2; x += 30) {
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.17), new THREE.MeshStandardMaterial({ map: nameTex, emissive: 0xffffff, emissiveMap: nameTex, emissiveIntensity: 0.4 }));
        sign.position.set(x, 2.6, pz + k * 6.38);
        sign.rotation.y = face;
        g.add(sign);
      }
      const pl = new THREE.PointLight(0xf2f6f8, 30, 40, 1.2);
      pl.position.set(0, 3, pz);
      g.add(pl);
    } else {
      // ground station: canopy and half-height edge barrier
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(L0, 0.2, 14), new THREE.MeshStandardMaterial({ color: 0x9fa3a5, roughness: 0.6, metalness: 0.3 }));
      canopy.position.set(0, 4.2, pz);
      g.add(canopy);
      for (let x = -L0 / 2 + 4; x < L0 / 2; x += 10) {
        const c = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4.2, 0.3), frame);
        c.position.set(x, 2.1, pz + k * 1);
        g.add(c);
      }
      const rail = new THREE.Mesh(new THREE.BoxGeometry(L0, 1.3, 0.04), glass);
      rail.position.set(0, 0.65, psdZ);
      g.add(rail);
      const nameTex = textBoard([{ text: st.name.zh, size: 120, weight: 700 }, { text: st.name.en, size: 52, color: '#a6a9a8' }], 1024, 300);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.17), new THREE.MeshStandardMaterial({ map: nameTex, emissive: 0xffffff, emissiveMap: nameTex, emissiveIntensity: 0.3 }));
      sign.position.set(0, 3.2, pz + k * 1.2);
      sign.rotation.y = face;
      g.add(sign);
    }
    if (token !== this.stationToken || this.left) {
      disposeObject(g); // superseded while its textures loaded
      return;
    }
    disposeObject(this.stationGroup);
    this.stationGroup.clear();
    this.stationGroup.add(g);
    this.stationGroup.position.x = atS;
    this.stationGroup.userData.key = st.key;
  }

  // ------------------------------------------------------------------ lifecycle
  enter() {
    const carried = takeCar();
    if (carried && this.carGroup) { this.carGroup.removeFromParent(); this.scene.add(carried); this.carGroup = carried; carried.position.set(0, 0, 0); }
    const { player, ui, input, nav } = this.ctx;
    player.collision = this.carCollision;
    player.bounds = {
      minX: CAR_OFFSETS[0] - CAR.len / 2 + 0.5,
      maxX: CAR_OFFSETS[CAR_OFFSETS.length - 1] + CAR.len / 2 - 0.5,
      minZ: -CAR.w / 2 + 0.55,
      maxZ: CAR.w / 2 - 0.55,
    };
    player.opts.eyeHeight = 1.6;
    const ho = this.params.handoff;
    if (ho) {
      // carried over from the platform scene's departing train: same place in the car, same speed
      const b = player.bounds;
      // car frame: +X = travel, -Z = left of travel; slide along the car if that spot is taken by a passenger
      let px = clamp(ho.pose.u, b.minX, b.maxX), pz = clamp(-ho.pose.w, b.minZ, b.maxZ);
      const taken = (x: number, z: number) => this.blocked.some(([bx, bz, w, d]) => Math.abs(x - bx) < w / 2 + 0.32 && Math.abs(z - bz) < d / 2 + 0.32);
      for (let k = 1; k < 40 && taken(px, pz); k++) px = clamp(ho.pose.u + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.25, b.minX, b.maxX);
      if (taken(px, pz)) pz = 0;
      player.teleport(px, pz, Math.atan2(-ho.pose.fx, ho.pose.fw), ho.pose.pitch);
      this.phase = 'run';
      this.phaseTime = 0;
      this.s = clamp(ho.travelled, 0, Math.max(0, this.D - HANDOFF_DIST - 1));
      this.v = clamp(ho.v, 0, VMAX);
      this.doorOpen = this.doorTarget = 0;
      if (ho.jump) this.jumpPending = true;
    } else {
      // stand by a door, looking across the car toward the departure platform (left of travel, -Z)
      player.teleport(2.0, 0.55, 0, -0.02);
      this.phase = 'dwell';
      this.phaseTime = DWELL - 2.5; // depart soon after boarding
      this.doorOpen = this.doorTarget = 1;
    }
    ui.showHud(true, 'ride');
    const tw = tBoth('towards'), term = this.terminus();
    ui.setLocation({ zh: '1号线 列车', en: 'Line 1 train' }, { zh: `${tw.zh} ${term.name.zh}`, en: `${tw.en} ${term.name.en}` });
    this.live = true;
    this.applyLook(this.open.visible);
    this.buildOverlay();
    this.offRefresh = i18n.on('change', () => this.buildOverlay());
    this.offKey = input.on('key', (code: string) => {
      if (code === 'KeyN' && !ui.modalOpen) this.jump();
    });
    this.hum = rollingHum();
    const zh = () => i18n.lang === 'zh';
    this.guide = new Guide({ ui, scene: this.scene, player: this.ctx.player, input });
    this.guide.setGoals([
      {
        id: 'ride',
        text: () => {
          const d = this.dest;
          const n = input.isTouch ? (zh() ? '点“跳到下一站”' : 'tap "Next station"') : zh() ? '按 N' : 'press N';
          if (this.phase === 'arrived') return zh() ? `已到 ${d.name.zh}` : `Arrived at ${d.name.en}`;
          return d.explorable
            ? zh()
              ? `直达 ${d.name.zh}：到站开门后走出车门下车 · 不想下车可${n}`
              : `Non-stop to ${d.name.en}: step off when the doors open · or ${n} to ride on`
            : zh()
              ? `开往 ${d.name.zh}`
              : `To ${d.name.en}`;
        },
      },
    ]);
    // the platform the doors will open onto
    if (this.useWorld) this.prep = nav.prepare('stationworld', { station: this.dest.key, start: 'platform' }); else this.prep = nav.prepare('platform', { station: this.dest.key, arrival: 'train', direction: this.dir });
    if (ho) {
      this.callNext();
      // N on the platform: cut ahead now, while the handover blink still covers the screen. If the train is
      // already near the stop (a late handover), it is the station the player asked for: no queued N.
      if (this.jumpPending) {
        this.jumpPending = false;
        if (this.D - this.s > JUMP_LEAD + 20) this.jump(true);
      }
    }
  }

  private terminus(): LineStation {
    const st = [...this.ctx.line.stations].sort((a, b) => a.order - b.order);
    return this.dir > 0 ? st[st.length - 1] : st[0];
  }

  private buildOverlay() {
    const { ui } = this.ctx;
    if (!this.layer) this.layer = ui.layer('ride-layer');
    clear(this.layer);
    this.pisEl = h('div.pis');
    this.stripEl = h('div.ride-progress');
    this.trainMarker = h('div.ride-train', icon('train'));
    this.stripAt = -1;
    this.refreshStrip();
    const skip = h(
      this.timeScale > 1 ? 'button.btn.primary' : 'button.btn',
      {
        type: 'button',
        onclick: (e: Event) => {
          e.stopPropagation();
          this.timeScale = this.timeScale > 1 ? 1 : 5;
          (e.currentTarget as HTMLElement).classList.toggle('primary', this.timeScale > 1);
        },
      },
      t('skip'),
    );
    this.jumpBtn = h(
      'button.btn',
      {
        type: 'button',
        onclick: (e: Event) => {
          e.stopPropagation();
          this.jump();
        },
      },
      t('jumpNext'),
    );
    const ctl = h('div.ride-controls', this.jumpBtn, skip);
    this.memoryEl = h('div.memory');
    this.layer.append(this.pisEl, this.stripEl, ctl, this.memoryEl);
    this.updatePis(true);
    // language switch: redraw the memory card that was on screen
    if (this.activeMemory) this.showMemory(this.activeMemory);
  }

  /** Intermediate station the train is running through right now (within its platform length). */
  private passing(): LineStation | null {
    if (this.phase !== 'run') return null;
    for (let i = 0; i < this.subs.length - 1; i++) {
      const at = this.subs[i].s1;
      if (Math.abs(this.s - at) < 75) return this.stops[i + 1];
    }
    return null;
  }

  private updatePis(force = false) {
    if (!this.pisEl) return;
    const pass = this.passing();
    const atStart = this.phase === 'dwell' || this.phase === 'closing';
    const st = atStart ? this.stops[0] : pass ?? this.dest;
    const label = atStart || this.phase === 'arrived' ? t('thisStation') : pass ? t('passing') : this.D - this.s < APPROACH_CALL ? t('arriving') : t('nextStation');
    const shown = this.phase === 'arrived' ? this.dest : st;
    const key = `${label}|${shown?.key}|${i18n.lang}`;
    if (this.jumpBtn) this.jumpBtn.style.display = this.canJump() ? '' : 'none';
    if (!force && this.pisEl.dataset.k === key) return;
    this.pisEl.dataset.k = key;
    clear(this.pisEl);
    const tr = shown?.transfers?.length ? (i18n.lang === 'zh' ? `可换乘 ${shown.transfers.map((x) => (x === 'GF' ? '广佛线' : x + '号线')).join(' ')}` : `Transfer: ${shown.transfers.map((x) => (x === 'GF' ? 'Guangfo' : 'Line ' + x)).join(', ')}`) : '';
    const term = this.terminus();
    const note = pass ? (i18n.lang === 'zh' ? '本站不停车' : 'Not stopping') : shown?.explorable ? (i18n.lang === 'zh' ? '★ 可出站探索' : '★ Explorable') : '';
    this.pisEl.append(
      h('div.pis-next', h('span.lbl', label), h('span.name', shown ? (i18n.lang === 'zh' ? shown.name.zh : shown.name.en) : ''), h('span.name-en', shown ? (i18n.lang === 'zh' ? shown.name.en : shown.name.zh) : '')),
      h('div.pis-led', `${t('towards')} ${L(term.name)}   ${tr}`),
      h('div.pis-led', note),
    );
  }

  private showMemory(m: Memory | undefined) {
    if (!this.memoryEl || !m) return;
    clear(this.memoryEl);
    const [ta] = i18n.both(m.title);
    this.memoryEl.append(h('div.lbl', t('memories')), h('div.yr', m.year), h('div.tt', ta), h('div.bd', L(m.body)));
    this.memoryEl.classList.add('in');
    this.activeMemory = m;
    clearTimeout(this.memoryTimer);
    this.memoryTimer = window.setTimeout(() => this.hideMemory(), 11000);
  }

  private hideMemory() {
    clearTimeout(this.memoryTimer);
    this.activeMemory = null;
    this.memoryEl?.classList.remove('in');
  }

  private memoryFor(sb: Sub, i: number): Memory | undefined {
    const mems = this.ctx.line.memories || [];
    const id1 = `${sb.a.key}-${sb.b.key}`, id2 = `${sb.b.key}-${sb.a.key}`;
    return mems.find((m) => m.segment === id1 || m.segment === id2) ?? mems[(i + sb.a.order) % Math.max(1, mems.length)];
  }

  /** "Next stop" call when leaving; the stop call with the get-off / next-station choice comes on approach. */
  private callNext() {
    const nx = this.dest;
    const tr = nx.transfers.filter((x) => x !== 'GF');
    const express = this.stops.length > 2;
    announce(
      `下一站，${nx.name.zh}。${express ? '途经车站不停车。' : ''}${tr.length ? `可换乘${tr.map((x) => x + '号线').join('、')}。` : ''}${nx.explorable ? '本站可出站探索。' : ''}`,
      `Next station, ${nx.name.en}.${express ? ' This train runs non-stop.' : ''}${tr.length ? ` Transfer to Line ${tr.join(' and ')}.` : ''}`,
    );
  }

  private callApproach() {
    const nx = this.dest;
    const key = this.ctx.input.isTouch ? '点击“跳到下一站”' : '按 N 键';
    if (nx.explorable) {
      announce(
        `前方到站，${nx.name.zh}。列车停稳开门后，可下车出站；或${key}，直接前往下一站。`,
        `Arriving at ${nx.name.en}. When the doors open, step off to leave the train, or ${this.ctx.input.isTouch ? 'tap Next station' : 'press N'} to ride on.`,
      );
    } else announce(`前方到站，${nx.name.zh}，终点站。`, `Arriving at ${nx.name.en}, the terminus.`);
  }

  private canJump() {
    if (this.handingOff || this.jumping || this.jumpQueued || this.phase === 'arrived') return false;
    // close to an explorable stop the press is passed on to the platform (its doors close again right away)
    return this.phase !== 'run' || this.D - this.s > JUMP_LEAD + 20 || this.useWorld;
  }

  /**
   * N / "Next station": skip the run and cut to the approach of the stop (short fade; `instant` when a
   * handover blink already covers the screen). Near the stop, the press is queued for the platform scene.
   */
  private jump(instant = false) {
    if (!this.canJump()) return;
    if (this.phase === 'dwell' || this.phase === 'closing') {
      this.jumpPending = true;
      if (this.phase === 'dwell') this.phaseTime = DWELL; // close the doors now
      return;
    }
    this.jumpPending = false;
    if (this.D - this.s <= JUMP_LEAD + 20) {
      this.jumpQueued = true;
      this.updatePis(true);
      return;
    }
    const cut = () => {
      this.s = this.D - JUMP_LEAD;
      this.v = VMAX;
      this.hideMemory();
      this.memoryShownFor = this.subs.length;
      if (this.placed !== this.stops.length - 1) {
        this.placed = this.stops.length - 1;
        this.placeStation(this.dest, this.D, this.plat);
      }
      const surf = this.surfaceAt(this.s);
      if ((surf === 'ground') !== this.open.visible) this.applySurface(surf);
      this.updatePis(true);
      this.refreshStrip();
    };
    if (instant) {
      cut();
      return;
    }
    this.jumping = true;
    const { ui } = this.ctx;
    ui.fade(1, 200)
      .then(() => {
        if (this.left) return;
        cut();
        return ui.fade(0, 320);
      })
      .finally(() => {
        this.jumping = false;
      });
  }

  /** The player's pose in car-local terms (the car is the origin; +X = travel, +Z = platform side). */
  private pose(): TrainPose {
    const { player } = this.ctx;
    const f = player.forward();
    // relative to the centre of the car the player is in
    const car = CAR_OFFSETS.reduce((a, b) => (Math.abs(b - player.position.x) < Math.abs(a - player.position.x) ? b : a), 0);
    return { u: player.position.x - car, w: -player.position.z, fx: f.x, fw: -f.z, pitch: player.pitch };
  }

  /** Hand the braking train over to the prepared platform scene. */
  private tryHandoff() {
    const p = this.prep;
    // not while the player is reading a panel (line map, passport): the swap would close it under them
    if (this.handingOff || !p || p.state !== 'ready' || this.ctx.ui.modalOpen) return;
    this.handingOff = true;
    this.ctx.nav
      .handoff(p, {
        blink: false,
        before: () => {
          if (this.carGroup) carryCar(this.carGroup);
          (p.params as any).onFoot = true;   // 玩家已经下车，落地在站台而不是车厢里
          (p.params as any).handoff = { pose: this.pose(), remaining: Math.max(0, this.D - this.s), v: this.phase === 'run' ? this.v : 0, jump: this.jumpQueued };
        },
      })
      .then((ok) => {
        if (!ok) this.handingOff = false;
      });
  }

  update(dt0: number, time: number) {
    const { player } = this.ctx;
    player.update(dt0);
    this.guide?.update(dt0);
    const dt = dt0 * this.timeScale;
    this.phaseTime += dt;
    switch (this.phase) {
      case 'dwell':
        this.v = 0;
        if (this.phaseTime > DWELL) {
          this.phase = 'closing';
          this.phaseTime = 0;
          this.doorTarget = 0;
          chime('close');
          this.updatePis();
          this.callNext();
        }
        break;
      case 'closing':
        if (this.phaseTime > 2.6) {
          this.phase = 'run';
          this.phaseTime = 0;
          this.memoryShownFor = -1;
          this.updatePis();
          if (this.jumpPending) this.jump();
        }
        break;
      case 'run': {
        // accelerate to VMAX, then brake at BRAKE so the train stops exactly at D
        const rem = this.D - this.s;
        if (rem <= (this.v * this.v) / (2 * BRAKE) + 0.05) this.v = Math.sqrt(Math.max(0, 2 * BRAKE * rem));
        else this.v = Math.min(VMAX, this.v + ACCEL * dt);
        this.s = Math.min(this.D, this.s + Math.max(this.v, rem < 2 ? 0.3 : 0) * dt);
        const surf = this.surfaceAt(this.s);
        if ((surf === 'ground') !== this.open.visible) this.applySurface(surf);
        // platforms of the stations we run through, then the one we stop at
        const nk = this.placed + 1;
        if (nk < this.stops.length && this.s > (this.placed === 0 ? 0 : this.subs[this.placed - 1].s1) + 160) {
          this.placed = nk;
          this.placeStation(this.stops[nk], this.subs[nk - 1].s1, nk === this.stops.length - 1 ? this.plat : -1);
        }
        const si = this.subAt(this.s);
        const sb = this.subs[si];
        if (sb && this.memoryShownFor < si && this.s > sb.s0 + 0.25 * (sb.s1 - sb.s0) && this.s < sb.s1 - 60 && this.D - this.s > APPROACH_CALL) {
          this.memoryShownFor = si;
          this.showMemory(this.memoryFor(sb, si));
        }
        if (!this.approachCalled && this.D - this.s < APPROACH_CALL) {
          this.approachCalled = true;
          this.callApproach();
        }
        if (this.stripAt !== si) this.refreshStrip();
        this.updatePis();
        // 到站不再自动切场景：停稳后由玩家自己按 E 下车（见 arrive() 的出口交互）
        if (this.D - this.s < 0.03) this.arrive();
        break;
      }
      case 'arrived':
        // stopped without a handover: the platform was still loading, or a panel was open. Hand over as soon
        // as possible; load it the normal way only if the background load failed or is taking too long.
        if (this.useWorld && !this.handingOff && !this.left) {
          const ps = this.prep?.state;
          const now = performance.now();
          // 玩家按了 E（this.exiting）才交接；否则就停在站里等
          if (this.exiting && ps === 'ready') this.tryHandoff();
          else if (this.exiting && !this.ctx.ui.modalOpen && now >= this.retryAt && (ps !== 'loading' || now - this.stoppedAt > 8000)) this.fallbackPlatform();
        }
        break;
    }
    // scroll the outside world opposite to travel; tunnel/open segments wrap
    const scroll = this.s;
    this.outside.position.x = -scroll;
    this.tunnel.position.x = Math.floor(scroll / 60) * 60;
    this.open.position.x = Math.floor(scroll / 50) * 50;
    if (this.sky) this.sky.dome.position.set(scroll, 0, 0);
    // moving tunnel light patches
    for (let i = 0; i < this.tunnelLights.length; i++) {
      const l = this.tunnelLights[i];
      l.position.x = ((((-scroll * 1 + i * 15) % 30) + 30) % 30) - 15;
    }
    for (const ch of this.passengers) {
      if (Math.abs(ch.position.x - player.position.x) < 30) ch.update(dt0);
      else ch.ensurePosed();
    }
    // doors
    this.doorOpen += (this.doorTarget - this.doorOpen) * Math.min(1, dt0 * 3);
    for (const d of this.doors) d.obj.position.x = d.x0 + d.dir * 0.66 * this.doorOpen;
    // subtle car sway with speed
    const sway = (this.v / VMAX) * 0.004;
    this.ctx.engine.camera.rotation.z = Math.sin(time * 1.7) * sway;
    this.ctx.engine.camera.position.y += Math.sin(time * 9.0) * sway * 0.6;
    this.hum?.set(this.v / VMAX, !this.open.visible);
    // progress marker
    if (this.trainMarker && this.stripEl) {
      const stops = this.ctx.line.stations.length;
      const sb = this.subs[this.subAt(this.s)];
      const frac = sb ? clamp((this.s - sb.s0) / Math.max(1, sb.s1 - sb.s0), 0, 1) : 0;
      const pos = (sb ? sb.a.order : this.stops[0].order) + frac * this.dir;
      this.trainMarker.style.left = `calc(${((pos + 0.5) / stops) * 100}% )`;
    }
  }

  private arrive() {
    this.s = this.D;
    this.v = 0;
    this.phase = 'arrived';
    this.stoppedAt = performance.now();
    this.phaseTime = 0;
    this.hideMemory();
    this.updatePis(true);
    this.refreshStrip();
    const st = this.dest;
    if (st.explorable) {
      // 到站不切场景：留在车里，开门，等玩家按 E 下车（这样车厢全程是同一节）
      if (this.placed !== this.stops.length - 1) { this.placed = this.stops.length - 1; this.placeStation(this.dest, this.D, this.plat); }
      // 到站后车窗外应当是站台，而不是隧道壳：藏掉隧道/郊野，只留站台组
      this.tunnel.visible = false;
      this.open.visible = false;
      this.stationGroup.visible = true;
      if (this.sky) { this.sky.sun.visible = false; this.sky.hemi.visible = false; }
      this.doorTarget = 1;
      chime('arrive');
      announce(`${st.name.zh}到了。按 E 下车到站台。`, `Arrived at ${st.name.en}. Press E to step out.`);
      const pl = this.ctx.player.position;
      this.ctx.interactor.add({
        id: 'ride-exit', kind: 'door',
        position: new THREE.Vector3(pl.x, pl.y + 0.9, pl.z),
        radius: 6.0,
        label: () => 'E 下车 · 站台',
        onActivate: () => { this.exiting = true; },
      });
      this.ctx.store.setLocation({ scene: 'ride', station: st.key, direction: this.dir });
      return;
    }
    chime('arrive');
    announce(`${st.name.zh}到了，本站暂不开放出站探索。请在线路图上选择下一个目的地。`, `We are now at ${st.name.en}. Please choose your next destination on the line map.`);
    this.arriveTimer = window.setTimeout(() => {
      if (!this.left) this.ctx.nav.openLineMap(true, st.key);
    }, 2600 / this.timeScale);
  }

  /** Normal (loading screen) platform load, standing at the stop with the player where they are in the car. */
  private fallbackPlatform() {
    this.handingOff = true;
    this.ctx.nav.discard(this.prep);
    this.prep = null;
    const arrive = this.useWorld
      ? this.ctx.nav.stationworld(this.dest.key, 'platform')
      : this.ctx.nav.platform({ station: this.dest.key, arrival: 'train', direction: this.dir, handoff: { pose: this.pose(), remaining: 0, v: 0, jump: this.jumpQueued } });
    arrive
      .then((ok) => {
        if (!ok && !this.left) {
          this.handingOff = false;
          // try again in a while (not every frame: each failed attempt flashes the loading screen)
          this.stoppedAt = performance.now();
          this.retryAt = this.stoppedAt + 6000;
          this.prep = this.useWorld ? this.ctx.nav.prepare('stationworld', { station: this.dest.key, start: 'platform' }) : this.ctx.nav.prepare('platform', { station: this.dest.key, arrival: 'train', direction: this.dir });
        }
      });
  }

  private refreshStrip() {
    if (!this.stripEl || !this.trainMarker) return;
    const si = this.phase === 'arrived' ? this.subs.length : this.subAt(this.s);
    this.stripAt = si;
    const strip = lineStrip(this.ctx.line, { current: this.stops[Math.min(si, this.stops.length - 1)]?.key, selected: this.dest?.key });
    strip.appendChild(this.trainMarker);
    clear(this.stripEl);
    this.stripEl.appendChild(strip);
  }

  leave() {
    this.left = true;
    this.live = false;
    this.ctx.engine.setLook(DEFAULT_LOOK);
    clearTimeout(this.arriveTimer);
    clearTimeout(this.memoryTimer);
    // leaving mid-ride (line map, back to the title): silence the queued announcements; on the handover to the
    // platform the arrival call is still talking about the station the player is pulling into
    if (!this.handingOff && this.phase !== 'arrived') stopAnnouncements();
    this.hum?.stop();
    this.hum = null;
    this.offRefresh?.();
    this.offKey?.();
    this.offKey = null;
    this.layer?.remove();
    this.layer = null;
    this.guide?.dispose();
    this.guide = null;
    this.ctx.player.bounds = null;
    this.ctx.player.collision = null;
    this.ctx.engine.camera.rotation.z = 0;
  }

  dispose() {
    clearTimeout(this.arriveTimer);
    clearTimeout(this.memoryTimer);
    this.ctx.nav.discard(this.prep); // no-op once it has been handed over
    for (const tx of this.headerCache.values()) tx.dispose();
    for (const ch of this.passengers) ch.dispose();
    this.sky?.dispose();
    disposeObject(this.scene);
    this.scene.clear();
  }
}

/**
 * Box with facade UVs in metres (u along each wall, v up, 7.2 m x 6.4 m per facade tile) so one shared
 * texture fits every building size; roofs sample a single texel. Face order follows BoxGeometry: +x, -x, +y, -y, +z, -z.
 */
function facadeBox(w: number, hh: number, d: number) {
  const g = new THREE.BoxGeometry(w, hh, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const scale: Array<[number, number]> = [[d / 7.2, hh / 6.4], [d / 7.2, hh / 6.4], [0.002, 0.002], [0.002, 0.002], [w / 7.2, hh / 6.4], [w / 7.2, hh / 6.4]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k;
    uv.setXY(i, uv.getX(i) * scale[f][0], uv.getY(i) * scale[f][1]);
  }
  return g;
}

export default (ctx: SceneContext) => new RideScene(ctx);
