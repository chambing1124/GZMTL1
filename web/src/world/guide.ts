import * as THREE from 'three';
import type { CollisionWorld } from '../core/Collision';
import type { FPController } from '../core/FPController';
import type { Input } from '../core/Input';
import type { UI } from '../ui/UI';
import { h, clear } from '../ui/dom';
import { i18n } from '../core/i18n';

/**
 * Wayfinding shared by every scene (feedback item 5): a banner with the current goal, an arrow that turns
 * with the view, the walking distance, and a chain of floor arrows along a route that goes around walls.
 * Several goals can be offered at once; G (or tapping the banner) switches between them.
 */

export interface XZ {
  x: number;
  z: number;
}

export interface GuideGoal {
  id: string;
  /** what to do, localised; read again on every refresh, so it may carry live numbers */
  text: () => string;
  /** where to go (scene x, z), or null for a text-only goal; may move (e.g. the nearest train door) */
  at?: () => XZ | null;
  /** within this many metres the goal is reached: the floor arrows go and `arrived` replaces the text */
  near?: number;
  arrived?: () => string;
}

export interface GuideOptions {
  ui: UI;
  scene: THREE.Scene;
  player: FPController;
  input: Input;
  /** route grid over the scene's walls; without one the arrow points straight at the goal */
  grid?: NavGrid | null;
  /** floor height under a route point (prev = the height of the point before it, for multi-level floors); null = no arrow here */
  floorY?: (x: number, z: number, prev: number) => number | null;
  /** floor arrows: size and spacing in metres, how many at most (0 = none) */
  arrows?: { size: number; step: number; count: number };
}

const FAR = 0xffff;

/**
 * Walkability grid rasterised from a CollisionWorld, with walking-distance fields towards goals.
 * A field gives every open cell its walking cost to the goal, so the route from wherever the player stands
 * is a walk downhill: no search per frame, and leaving the route costs nothing.
 */
export class NavGrid {
  readonly nx: number;
  readonly nz: number;
  readonly blocked: Uint8Array;
  private fields = new Map<string, Uint16Array>();

  constructor(
    readonly col: CollisionWorld,
    readonly x0: number,
    readonly z0: number,
    x1: number,
    z1: number,
    readonly cell: number,
  ) {
    this.nx = Math.max(1, Math.ceil((x1 - x0) / cell));
    this.nz = Math.max(1, Math.ceil((z1 - z0) / cell));
    this.blocked = new Uint8Array(this.nx * this.nz);
    // sampled at under half a cell, so a wall is an unbroken (8-connected) chain that 4-connected steps cannot slip through
    const step = cell * 0.45;
    // A post occupies a circle rather than a single sample. Reserve body clearance too.
    for (const d of col.discs()) {
      const radius = d.r + 0.38;
      const x = Math.floor((d.x-x0)/cell), z = Math.floor((d.z-z0)/cell);
      const n = Math.ceil(radius/cell);
      for (let i=Math.max(0,x-n); i<=Math.min(this.nx-1,x+n); i++)
        for (let j=Math.max(0,z-n); j<=Math.min(this.nz-1,z+n); j++) {
          if (Math.hypot(x0+(i+.5)*cell-d.x,z0+(j+.5)*cell-d.z) <= radius || (i===x && j===z))
            this.blocked[j*this.nx+i] = 1;
        }
    }
    for (const s of col.segments()) {
      const n = Math.max(1, Math.ceil(Math.hypot(s.bx - s.ax, s.bz - s.az) / step));
      for (let k = 0; k <= n; k++) {
        const c = this.cellOf(s.ax + ((s.bx - s.ax) * k) / n, s.az + ((s.bz - s.az) * k) / n);
        if (c >= 0) this.blocked[c] = 1;
      }
    }
  }

  /** grid over the walls' own extent (plus a margin) */
  static around(col: CollisionWorld, cell: number, margin = 1) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const s of col.segments()) {
      x0 = Math.min(x0, s.ax, s.bx);
      x1 = Math.max(x1, s.ax, s.bx);
      z0 = Math.min(z0, s.az, s.bz);
      z1 = Math.max(z1, s.az, s.bz);
    }
    if (!isFinite(x0)) return null;
    return new NavGrid(col, x0 - margin, z0 - margin, x1 + margin, z1 + margin, cell);
  }

  cellOf(x: number, z: number) {
    const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i;
  }

  centre(c: number): [number, number] {
    return [this.x0 + ((c % this.nx) + 0.5) * this.cell, this.z0 + (Math.floor(c / this.nx) + 0.5) * this.cell];
  }

  /** the open cell nearest to (x, z) within r metres (reachable in `field` when given), or -1 */
  open(x: number, z: number, r: number, field?: Uint16Array) {
    const ok = (c: number) => c >= 0 && !this.blocked[c] && (!field || field[c] < FAR);
    const c0 = this.cellOf(x, z);
    if (ok(c0)) return c0;
    const ci = Math.floor((x - this.x0) / this.cell), cj = Math.floor((z - this.z0) / this.cell);
    const R = Math.ceil(r / this.cell);
    let best = -1, bd = Infinity;
    for (let dj = -R; dj <= R; dj++)
      for (let di = -R; di <= R; di++) {
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) continue;
        const c = j * this.nx + i, d = di * di + dj * dj;
        if (d < bd && ok(c)) (bd = d), (best = c);
      }
    return best;
  }

  /**
   * Walking cost to the goal at (x, z) for every cell (octile: 5 per straight step, 7 per diagonal;
   * FAR = cannot get there), by Dijkstra over the open cells; cached per goal position.
   */
  field(x: number, z: number): Uint16Array | null {
    const key = `${x.toFixed(1)},${z.toFixed(1)}`;
    const hit = this.fields.get(key);
    if (hit) {
      // most recently used last
      this.fields.delete(key);
      this.fields.set(key, hit);
      return hit;
    }
    const start = this.open(x, z, 8);
    if (start < 0) return null;
    const n = this.nx * this.nz, nx = this.nx, nz = this.nz, B = this.blocked;
    const f = new Uint16Array(n).fill(FAR);
    const heap = new MinHeap(n);
    f[start] = 0;
    heap.push(start, 0);
    while (heap.size) {
      const c = heap.pop(), fc = f[c];
      if (heap.lastKey > fc) continue; // stale entry
      const i = c % nx, j = (c - i) / nx;
      for (let dj = -1; dj <= 1; dj++) {
        const jj = j + dj;
        if (jj < 0 || jj >= nz) continue;
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ii = i + di;
          if (ii < 0 || ii >= nx) continue;
          const k = jj * nx + ii;
          if (B[k]) continue;
          // diagonal steps only past two open cells (no corner cutting)
          if (di && dj && (B[j * nx + ii] || B[jj * nx + i])) continue;
          const d = fc + (di && dj ? 7 : 5);
          if (d < f[k] && d < FAR) {
            f[k] = d;
            heap.push(k, d);
          }
        }
      }
    }
    this.fields.set(key, f);
    if (this.fields.size > 6) this.fields.delete(this.fields.keys().next().value!);
    return f;
  }

  /**
   * Route from (x, z) to the goal of `field`: walk downhill through the grid (of the equally short steps,
   * the one most in line with the goal, so routes stay close to straight), then pull the string: drop
   * every corner that a straight, wall-clear line can skip. Null when the goal cannot be reached.
   */
  route(field: Uint16Array, x: number, z: number, goal: XZ, clearance: number): Array<[number, number]> | null {
    if (this.sees([x,z],[goal.x,goal.z],clearance)) return [[x,z],[goal.x,goal.z]] as Array<[number,number]>;
    let c = this.open(x, z, 2.5, field);
    if (c < 0) return null;
    const nx = this.nx, nz = this.nz, B = this.blocked, pts: Array<[number, number]> = [[x, z]];
    for (let guard = 0; guard < 40000 && field[c] > 0; guard++) {
      const i = c % nx, j = (c - i) / nx;
      const [cx, cz] = this.centre(c);
      let gx = goal.x - cx, gz = goal.z - cz;
      const gl = Math.hypot(gx, gz) || 1;
      gx /= gl;
      gz /= gl;
      let best = -1, bf = field[c], bd = -Infinity;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ii = i + di, jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
          const k = jj * nx + ii;
          if (B[k] || field[k] >= FAR) continue;
          if (di && dj && (B[j * nx + ii] || B[jj * nx + i])) continue;
          const via = field[k] + (di && dj ? 7 : 5);
          const al = (di * gx + dj * gz) / (di && dj ? Math.SQRT2 : 1);
          if (via < bf || (via === bf && al > bd)) (bf = via), (bd = al), (best = k);
        }
      if (best < 0 || field[best] >= field[c]) break;
      c = best;
      pts.push(this.centre(c));
    }
    pts.push([goal.x, goal.z]);
    return this.pull(pts, clearance);
  }

  /** a straight walk from a to b stays clear of walls by r on both sides */
  sees(a: [number, number], b: [number, number], r: number) {
    return !this.col.crosses(a[0],a[1],b[0],b[1],r);
  }

  /**
   * String pulling: from each kept point, the farthest later point in clear view becomes the next corner.
   * Searched by doubling then bisecting (a few line tests per corner instead of one per grid step); every
   * kept segment is tested, so the result stays clear even where visibility along the path is not monotonic.
   */
  pull(pts: Array<[number, number]>, r: number) {
    const out: Array<[number, number]> = [pts[0]];
    let i = 0;
    const last = pts.length - 1;
    while (i < last) {
      let ok = i + 1, step = 1;
      while (ok + step <= last && this.sees(pts[i], pts[ok + step], r)) {
        ok += step;
        step *= 2;
      }
      let bad = Math.min(last + 1, ok + step);
      while (bad - ok > 1) {
        const m = (ok + bad) >> 1;
        if (this.sees(pts[i], pts[m], r)) ok = m;
        else bad = m;
      }
      out.push(pts[ok]);
      i = ok;
    }
    return out;
  }
}

// ------------------------------------------------------------------ floor arrow texture (shared)
let chevron: THREE.CanvasTexture | null = null;
function chevronTexture() {
  if (chevron) return chevron;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.lineJoin = 'round';
  // two stacked chevrons pointing "up" the texture (= the direction of travel once laid on the floor)
  for (const y of [18, 62]) {
    g.beginPath();
    g.moveTo(64, y);
    g.lineTo(116, y + 44);
    g.lineTo(92, y + 44);
    g.lineTo(64, y + 18);
    g.lineTo(36, y + 44);
    g.lineTo(12, y + 44);
    g.closePath();
    g.fill();
  }
  chevron = new THREE.CanvasTexture(c);
  chevron.colorSpace = THREE.SRGBColorSpace;
  chevron.anisotropy = 4;
  (chevron.userData as { shared?: boolean }).shared = true;
  return chevron;
}

const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpP = new THREE.Vector3(), tmpS = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);
const tmpC = new THREE.Color();
const ARROW_COLOR = new THREE.Color(0xf3c43a);

export class Guide {
  private goals: GuideGoal[] = [];
  private idx = 0;
  private layer: HTMLElement;
  private box: HTMLElement;
  private arrowEl: HTMLElement;
  private textEl: HTMLElement;
  private distEl: HTMLElement;
  private nextEl: HTMLElement;
  private marks: THREE.InstancedMesh | null = null;
  private path: Array<[number, number]> | null = null;
  private pathGoal: XZ | null = null;
  private routedAt = -10;
  private placed: Array<{ x: number; z: number; s: number }> = [];
  private t = 1;
  private clock = 0;
  private offKey: () => void;
  private offLang: () => void;
  private shownText = '';

  constructor(private readonly o: GuideOptions) {
    this.layer = o.ui.layer('guide-layer');
    this.arrowEl = h('span.guide-arrow', '➤');
    this.textEl = h('span.guide-text');
    this.distEl = h('span.guide-dist');
    this.nextEl = h('button.guide-next', { type: 'button', onclick: (e: Event) => (e.stopPropagation(), this.cycle()) });
    this.box = h('div.guide', this.arrowEl, this.textEl, this.distEl, this.nextEl);
    this.layer.append(this.box);
    this.box.style.display = 'none';
    const a = o.arrows;
    if (a && a.count > 0) {
      const geo = new THREE.PlaneGeometry(a.size, a.size);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({ map: chevronTexture(), color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
      this.marks = new THREE.InstancedMesh(geo, mat, a.count);
      this.marks.count = 0;
      this.marks.frustumCulled = false;
      this.marks.renderOrder = 2;
      this.marks.name = 'GuideArrows';
      for (let i = 0; i < a.count; i++) this.marks.setColorAt(i, ARROW_COLOR);
      o.scene.add(this.marks);
    }
    this.offKey = o.input.on('key', (code: string) => {
      if (code === 'KeyG' && !o.ui.modalOpen) this.cycle();
    });
    this.offLang = i18n.on('change', () => (this.t = 1));
  }

  get goal(): GuideGoal | null {
    return this.goals[this.idx] ?? null;
  }

  /** Offer these goals; the one on screen stays if it is still offered, else `prefer`, else the first. */
  setGoals(goals: GuideGoal[], prefer?: string) {
    const cur = this.goal?.id;
    this.goals = goals;
    let i = goals.findIndex((g) => g.id === cur);
    if (i < 0 && prefer) i = goals.findIndex((g) => g.id === prefer);
    if (cur !== goals[Math.max(0, i)]?.id) this.t = 1;
    this.idx = Math.max(0, i);
  }

  /** switch the goal on screen to `id` (if offered) */
  select(id: string) {
    const i = this.goals.findIndex((g) => g.id === id);
    if (i >= 0 && i !== this.idx) {
      this.idx = i;
      this.t = 1;
    }
  }

  cycle() {
    if (this.goals.length < 2) return;
    this.idx = (this.idx + 1) % this.goals.length;
    this.t = 1;
  }

  update(dt: number) {
    this.clock += dt;
    this.t += dt;
    if (this.t >= 0.3) {
      this.t = 0;
      this.refresh();
    }
    this.point();
    this.pulse();
  }

  /** recompute route, text and floor arrows (a few times a second) */
  private refresh() {
    const g = this.goal;
    const p = this.o.player.position;
    this.box.style.display = g ? '' : 'none';
    if (!g) {
      this.path = null;
      if (this.marks) this.marks.count = 0;
      return;
    }
    const at = g.at?.() ?? null;
    const grid = this.o.grid;
    let path: Array<[number, number]> | null = null;
    if (at) {
      const r = grid ? Math.min(0.35, grid.cell * 1.2) : 0;
      const prev = this.path, pg = this.pathGoal;
      const same = !!prev && prev.length >= 2 && !!pg && Math.abs(pg.x - at.x) < 0.05 && Math.abs(pg.z - at.z) < 0.05;
      // the corners ahead still hold while the next one is in clear view (cheap); the full route every 2 s
      if (grid && same && this.clock - this.routedAt < 2 && grid.sees([p.x, p.z], prev![1], r)) path = grid.pull([[p.x, p.z], ...prev!.slice(1)], r);
      else {
        const f = grid?.field(at.x, at.z);
        if (grid && f) path = grid.route(f, p.x, p.z, at, r);
        this.routedAt = this.clock;
      }
      if (!path && (!grid || grid.sees([p.x,p.z],[at.x,at.z],r))) path = [[p.x, p.z], [at.x, at.z]];
    }
    this.path = path;
    this.pathGoal = at;
    let len = 0;
    if (path) for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    const reached = !!at && !!path && len < (g.near ?? 2);
    const text = at && !path ? g.text() + (i18n.lang === 'zh' ? ' · 请先返回开放通道' : ' · Return to an open path') : reached && g.arrived ? g.arrived() : g.text();
    const multi = this.goals.length > 1;
    const key = `${text}|${multi}|${this.idx}|${this.goals.length}|${i18n.lang}`;
    if (key !== this.shownText) {
      this.shownText = key;
      this.textEl.textContent = text;
      this.nextEl.style.display = multi ? '' : 'none';
      clear(this.nextEl);
      if (multi) this.nextEl.append(h('span.k', this.o.input.isTouch ? '⇄' : 'G'), `${this.idx + 1}/${this.goals.length}`);
      this.nextEl.title = i18n.lang === 'zh' ? '切换指引目标' : 'Switch guidance target';
    }
    this.distEl.textContent = at && !reached && len >= 3 ? `${Math.round(len)} m` : '';
    this.arrowEl.style.visibility = at && path && !reached ? 'visible' : 'hidden';
    this.box.classList.toggle('reached', reached);
    this.lay(reached || !this.o.grid ? null : path, len);
  }

  /** floor arrows at fixed distances from the goal, so they stay put while the player walks along them */
  private lay(path: Array<[number, number]> | null, len: number) {
    const m = this.marks, a = this.o.arrows;
    if (!m || !a) return;
    this.placed = [];
    if (!path || path.length < 2) {
      m.count = 0;
      return;
    }
    const p = this.o.player.position;
    let prevY = p.y;
    let seg = 0, segStart = 0;
    const segLen = (i: number) => Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
    // arc positions from the player: the first a little ahead, the last a step before the goal
    const first = len - Math.floor((len - 1.8) / a.step) * a.step;
    let n = 0;
    for (let s = first; s < len - a.step * 0.6 && n < a.count; s += a.step) {
      while (seg < path.length - 2 && s > segStart + segLen(seg)) segStart += segLen(seg++);
      const L = segLen(seg) || 1;
      const f = Math.min(1, (s - segStart) / L);
      const [ax, az] = path[seg], [bx, bz] = path[seg + 1];
      const x = ax + (bx - ax) * f, z = az + (bz - az) * f;
      const y = this.o.floorY ? this.o.floorY(x, z, prevY) : 0;
      if (y === null) continue;
      prevY = y;
      tmpQ.setFromAxisAngle(UP, Math.atan2(-(bx - ax), -(bz - az)));
      tmpP.set(x, y + 0.03, z);
      m.setMatrixAt(n++, tmpM.compose(tmpP, tmpQ, tmpS));
      this.placed.push({ x, z, s: len - s });
    }
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
  }

  /** a light running along the arrows towards the goal */
  private pulse() {
    const m = this.marks;
    if (!m || !m.count) return;
    for (let i = 0; i < m.count; i++) {
      const s = this.placed[i]?.s ?? 0;
      const w = 0.5 + 0.5 * Math.cos(s * 0.9 + this.clock * 4.2);
      m.setColorAt(i, tmpC.copy(ARROW_COLOR).multiplyScalar(0.55 + 0.6 * w * w));
    }
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  /** the banner arrow: towards the next route corner at least 2.5 m away, relative to the view */
  private point() {
    const path = this.path;
    if (!path || path.length < 2) return;
    const pl = this.o.player, p = pl.position;
    let tx = path[path.length - 1][0], tz = path[path.length - 1][1];
    for (let i = 1; i < path.length; i++) {
      if (Math.hypot(path[i][0] - p.x, path[i][1] - p.z) > 2.5) {
        [tx, tz] = path[i];
        break;
      }
    }
    // bearing measured like the view: 0 = -Z, clockwise from above; yaw 0 looks down -Z
    const rel = Math.atan2(tx - p.x, -(tz - p.z)) + pl.yaw;
    this.arrowEl.style.transform = `rotate(${(rel * 180) / Math.PI - 90}deg)`;
  }

  dispose() {
    this.offKey();
    this.offLang();
    this.layer.remove();
    if (this.marks) {
      this.marks.removeFromParent();
      this.marks.geometry.dispose();
      (this.marks.material as THREE.Material).dispose();
      this.marks.dispose();
      this.marks = null;
    }
  }
}

/** binary min-heap of cell indices keyed by cost (typed arrays; duplicates allowed, stale ones skipped by the caller) */
class MinHeap {
  private keys: Uint32Array;
  private vals: Int32Array;
  size = 0;
  /** key of the entry last popped */
  lastKey = 0;
  constructor(cap: number) {
    this.keys = new Uint32Array(Math.max(16, cap));
    this.vals = new Int32Array(Math.max(16, cap));
  }
  push(v: number, k: number) {
    if (this.size === this.keys.length) {
      const nk = new Uint32Array(this.size * 2), nv = new Int32Array(this.size * 2);
      nk.set(this.keys);
      nv.set(this.vals);
      this.keys = nk;
      this.vals = nv;
    }
    let i = this.size++;
    const K = this.keys, V = this.vals;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (K[p] <= k) break;
      K[i] = K[p];
      V[i] = V[p];
      i = p;
    }
    K[i] = k;
    V[i] = v;
  }
  pop(): number {
    const K = this.keys, V = this.vals;
    const top = V[0];
    this.lastKey = K[0];
    const n = --this.size;
    if (n > 0) {
      const k = K[n], v = V[n];
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && K[c + 1] < K[c]) c++;
        if (K[c] >= k) break;
        K[i] = K[c];
        V[i] = V[c];
        i = c;
      }
      K[i] = k;
      V[i] = v;
    }
    return top;
  }
}
