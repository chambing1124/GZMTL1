import { trainLed, ledText } from '../world/trainLed';
import { announceStop, stopAnnouncements } from '../world/announce';
import * as THREE from 'three';
import type { ArrivalHandoff, Prepared, SceneContext } from './types';
import { ACCEL, BRAKE, HANDOFF_DIST } from '../world/train';
import { setGroupVisible } from '../core/visibility';
import { carryCar } from './carCarry';

export class StationService {
  phase: 'waiting' | 'arriving' | 'open' | 'closing' | 'leaving' = 'waiting';
  /** 同场景行驶（世界坐标）接管后，服务自身停止推进 */
  suspended = false;
  /** 发车瞬间回调：返回 true 表示由外部接管，不再走 handoff */
  onDepart?: () => boolean;
  timer: number;
  distance = -HANDOFF_DIST;
  private duration = 0;
  private approachDistance = HANDOFF_DIST;
  private elapsed = 0;
  private aperture = 0;
  private doors: THREE.Object3D[] = [];
  private visible = false;
  private aboard = false;
  private ride: Prepared<'ride'> | null = null;
  private swapping = false;

  constructor(readonly dir: 1 | -1, public stop: number, readonly z: number, readonly floor: number,
    readonly from: string, readonly to: string | undefined, public car: THREE.Group, readonly ctx: SceneContext,
    private readonly screens: { obj: THREE.Object3D; base: number; slide: number }[]) {
    this.timer = dir === 1 ? 18 : 36;
    this.bind(car);
    setGroupVisible(car, false);
  }

  private bind(car: THREE.Group) {
    this.car = car;
    car.rotation.y = this.dir === 1 ? 0 : Math.PI;
    car.position.set(this.stop + this.dir * this.distance, this.floor, this.z);
    this.doors = [];
    car.traverse(o => { if (o.userData.slidingDoor) this.doors.push(o); });
  }

  receive(car: THREE.Group, arrival: ArrivalHandoff) {
    const parent = this.car.parent!;
    this.car.removeFromParent();
    parent.add(car);
    const stopped = arrival.remaining <= 0.03;
    this.distance = stopped ? 0 : -arrival.remaining;
    this.aperture = 0;
    this.bind(car);
    this.aboard = true;
    if (stopped) this.openAtStop();
    else this.approach(arrival.v);
    const p = arrival.pose;
    this.ctx.player.teleport(car.position.x + this.dir * p.u, this.z - this.dir * p.w,
      Math.atan2(-this.dir * p.fx, this.dir * p.fw), p.pitch);
    this.ctx.player.position.y = this.floor;
  }

  private approach(v: number) {
    this.phase = 'arriving';
    this.elapsed = 0;
    this.approachDistance = -this.distance;
    this.duration = 2 * this.approachDistance / Math.max(1, v);
  }

  private openAtStop() {
    this.phase = 'open';
    this.timer = 16;
    const station = this.ctx.line.stations.find(s => s.key === this.from);
    if (this.aboard && station) announceStop(station, 'arrived');
  }

  private doorway(x: number) {
    const u = (x - this.car.position.x) * this.dir;
    const i = Math.round(u / 22.8);
    if (i < -2 || i > 3) return false;
    const local = u - i * 22.8;
    const door = Math.round(local / 4.6);
    if (Math.abs(door) > 2 || Math.abs(local - door * 4.6) > 0.46) return false;
    // A timer alone cannot prove a clear opening: both pairs of leaves must
    // actually have moved away from this doorway in the rendered scene.
    const center = this.dir * ((i - 0.5) * 22.8 + door * 4.6);
    return [-1, 1].every(sign =>
      this.doors.some(o => o.userData.slidingDoor.dir === sign && o.visible &&
        (o.position.x - o.userData.slidingDoor.base) * sign >= 0.68) &&
      this.screens.some(d => d.slide === sign && Math.abs(d.base - center - sign * 0.5) < 0.02 &&
        (d.obj.position.x - d.base) * sign >= 0.77));
  }

  status() {
    if (!this.to && !this.aboard) return '终点 · 不载客';
    if (this.phase === 'waiting') return Math.ceil(this.timer) + ' 秒';
    return { arriving: '正在进站', open: '已到站', closing: '正在关门', leaving: '已发车' }[this.phase];
  }

  update(dt: number, oldZ: number, oldX = this.ctx.player.position.x) {
    if (this.suspended) return;   // 同场景行驶接管后，服务不再写车厢位置（否则会被 distance≤150 钳死在半路）
    const p = this.ctx.player.position;
    const underground = p.y < this.floor + 1.2;
    const before = this.distance;
    const platformEdge = this.z - this.dir * 1.54;
    const oldSide = (oldZ - platformEdge) * this.dir;
    const side = (p.z - platformEdge) * this.dir;
    if (underground && (this.aboard || oldSide <= 0 && side > -0.32)) {
      const open = this.phase === 'open' && this.aperture > 0.85 && this.doorway(p.x);
      if (!this.aboard) {
        if (!open || !this.to) p.z = platformEdge - this.dir * 0.32;
        else if (side > 0) this.aboard = true;
      } else if (this.aboard && side <= 0 && open) {
        this.aboard = false;
        stopAnnouncements();
        this.ctx.nav.discard(this.ride);
        this.ride = null;
      } else if (this.aboard) {
        let u = THREE.MathUtils.clamp((p.x - this.car.position.x) * this.dir, -56.1, 78.9);
        let w = THREE.MathUtils.clamp((p.z - this.z) * this.dir, open ? -1.55 : -1.18, 1.05);
        const oldU = (oldX - this.car.position.x) * this.dir;
        const ci = THREE.MathUtils.clamp(Math.round(u / 22.8), -2, 3);
        const local = u - ci * 22.8;
        if (Math.abs(local) > 10.65 && Math.abs(w) > 0.42) {
          if (Math.abs(oldU - ci * 22.8) <= 10.65) u = ci * 22.8 + Math.sign(local) * 10.65;
          else w = THREE.MathUtils.clamp(w, -0.42, 0.42);
        }
        p.x = this.car.position.x + this.dir * u;
        p.z = this.z + this.dir * w;
      }
    }
    if (this.phase === 'waiting' && this.to) {
      this.timer -= dt;
      if (this.timer <= 0) this.approach(Math.sqrt(2 * BRAKE * HANDOFF_DIST));
    } else if (this.phase === 'arriving') {
      this.elapsed += dt;
      this.distance = -this.approachDistance * Math.pow(Math.max(0, 1 - this.elapsed / this.duration), 2);
      if (this.distance === 0) this.openAtStop();
    } else if (this.phase === 'open') {
      if (this.aboard && this.to && !this.ride) this.ride = this.ctx.nav.prepare('ride', { from: this.from, to: this.to, direction: this.dir });
      this.timer -= dt;
      if (this.timer <= 0 && (!this.aboard || this.ride?.state === 'ready')) this.phase = 'closing';
      if (this.ride?.state === 'failed' && this.timer < -5) { this.ride = null; this.timer = 3; }
    } else if (this.phase === 'closing' && this.aperture === 0) {
      this.phase = 'leaving'; this.elapsed = 0;
    } else if (this.phase === 'leaving') {
      this.elapsed += dt;
      this.distance = Math.min(HANDOFF_DIST, ACCEL * this.elapsed * this.elapsed / 2);
    }
    this.car.position.x = this.stop + this.dir * this.distance;
    if (this.aboard) {
      p.x += this.dir * (this.distance - before);
      p.y = this.floor;
      if (this.distance !== before) this.ctx.player.syncView();
    }
    this.aperture = THREE.MathUtils.clamp(this.aperture + dt * (this.phase === 'open' ? 0.72 : -0.72), 0, 1);
    for (const obj of this.doors) {
      const d = obj.userData.slidingDoor;
      obj.position.x = d.base + d.dir * 0.74 * (d.side < 0 ? this.aperture : 0);
    }
    for (const d of this.screens) d.obj.position.x = d.base + d.slide * 0.94 * this.aperture;
    const visible = underground && this.phase !== 'waiting';
    if (visible) {
      const current = this.ctx.line.stations.find(s => s.key === this.from)!;
      const next = this.ctx.line.stations.find(s => s.key === this.to);
      const leaving = next && (this.phase === 'leaving' || this.phase === 'closing');
      trainLed(this.car, ledText(this.dir, leaving ? 'next' : this.phase === 'arriving' ? 'approach' : 'arrived',
        leaving ? next.name : current.name), dt);
    }
    if (visible !== this.visible) { setGroupVisible(this.car, visible); this.visible = visible; }
    // 发车即交接：车厢与玩家一起交给 RideScene，行驶途中不再换场景
    if (this.phase !== 'leaving' || this.distance > 0.6) return;
    if (this.onDepart?.()) return;   // 同场景行驶接管：不切场景
    if (this.aboard && this.ride && !this.swapping) {
      const f = this.ctx.player.forward();
      const pose = { u: this.dir * (p.x - this.car.position.x), w: this.dir * (this.z - p.z), fx: this.dir * f.x, fw: -this.dir * f.z, pitch: this.ctx.player.pitch };
      this.ride.params.handoff = { pose, travelled: 0, v: 0 };
      this.swapping = true;
      void this.ctx.nav.handoff(this.ride, { before: () => carryCar(this.car) }).then(ok => { if (!ok) this.swapping = false; });
    } else if (!this.aboard) { this.phase = 'waiting'; this.distance = -HANDOFF_DIST; this.timer = 35; }
  }

  get opening() { return this.aperture; }
  get occupied() { return this.aboard; }
  dispose() { this.ctx.nav.discard(this.ride); }
}
