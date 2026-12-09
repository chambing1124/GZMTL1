import * as THREE from 'three';
import type { ArrivalHandoff, Prepared, SceneContext } from './types';
import { ACCEL, BRAKE, HANDOFF_DIST } from '../world/train';
import { setGroupVisible } from '../core/visibility';
import { carryCar } from './carCarry';

export class StationService {
  phase: 'waiting' | 'arriving' | 'open' | 'closing' | 'leaving' = 'waiting';
  timer: number;
  distance = -HANDOFF_DIST;
  private duration = 0;
  private elapsed = 0;
  private aperture = 0;
  private doors: THREE.Object3D[] = [];
  private visible = false;
  private aboard = false;
  private ride: Prepared<'ride'> | null = null;
  private swapping = false;

  constructor(readonly dir: 1 | -1, readonly stop: number, readonly z: number, readonly floor: number,
    readonly from: string, readonly to: string | undefined, public car: THREE.Group, readonly ctx: SceneContext) {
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
    this.distance = -arrival.remaining;
    this.bind(car);
    this.approach(arrival.v);
    this.aboard = true;
    const p = arrival.pose;
    this.ctx.player.teleport(car.position.x + this.dir * p.u, this.z - this.dir * p.w,
      Math.atan2(-this.dir * p.fx, this.dir * p.fw), p.pitch);
    this.ctx.player.position.y = this.floor;
  }

  private approach(v: number) {
    this.phase = 'arriving';
    this.elapsed = 0;
    this.duration = 2 * HANDOFF_DIST / Math.max(1, v);
  }

  private doorway(x: number) {
    const u = (x - this.car.position.x) * this.dir;
    const i = Math.round(u / 23.2);
    if (i < -2 || i > 3) return false;
    const local = u - i * 23.2;
    return [-9.2, -4.6, 0, 4.6, 9.2].some(d => Math.abs(local - d) < 0.56);
  }

  status() {
    if (!this.to && !this.aboard) return '终点 · 不载客';
    if (this.phase === 'waiting') return Math.ceil(this.timer) + ' 秒';
    return { arriving: '正在进站', open: '已到站', closing: '正在关门', leaving: '已发车' }[this.phase];
  }

  update(dt: number, oldZ: number) {
    const p = this.ctx.player.position;
    const underground = p.y < this.floor + 4;
    const before = this.distance;
    const platformEdge = this.z - this.dir * 1.4;
    const oldSide = (oldZ - platformEdge) * this.dir;
    const side = (p.z - platformEdge) * this.dir;
    if (underground && (this.aboard || oldSide <= 0 && side > 0)) {
      const open = this.phase === 'open' && this.aperture > 0.85 && this.doorway(p.x);
      if (!this.aboard && side > 0) {
        if (open && this.to) this.aboard = true;
        else p.z = platformEdge - this.dir * 0.01;
      } else if (this.aboard && side <= 0 && open) {
        this.aboard = false;
        this.ctx.nav.discard(this.ride);
        this.ride = null;
      } else if (this.aboard) {
        const u = THREE.MathUtils.clamp((p.x - this.car.position.x) * this.dir, -57, 80);
        p.x = this.car.position.x + this.dir * u;
        p.z = this.z + this.dir * THREE.MathUtils.clamp((p.z - this.z) * this.dir, -1.39, 1.05);
      }
    }
    if (this.phase === 'waiting' && this.to) {
      this.timer -= dt;
      if (this.timer <= 0) this.approach(Math.sqrt(2 * BRAKE * HANDOFF_DIST));
    } else if (this.phase === 'arriving') {
      this.elapsed += dt;
      this.distance = -HANDOFF_DIST * Math.pow(Math.max(0, 1 - this.elapsed / this.duration), 2);
      if (this.distance === 0) { this.phase = 'open'; this.timer = 16; }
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
    this.aperture = THREE.MathUtils.clamp(this.aperture + dt * (this.phase === 'open' ? 1 : -1), 0, 1);
    for (const obj of this.doors) {
      const d = obj.userData.slidingDoor;
      obj.position.x = d.base + d.dir * 0.66 * (d.side < 0 ? this.aperture : 0);
    }
    const visible = underground && this.phase !== 'waiting';
    if (visible !== this.visible) { setGroupVisible(this.car, visible); this.visible = visible; }
    if (this.phase !== 'leaving' || this.distance < HANDOFF_DIST) return;
    if (this.aboard && this.ride && !this.swapping) {
      const f = this.ctx.player.forward();
      const pose = { u: this.dir * (p.x - this.car.position.x), w: this.dir * (this.z - p.z), fx: this.dir * f.x, fw: -this.dir * f.z, pitch: this.ctx.player.pitch };
      this.ride.params.handoff = { pose, travelled: HANDOFF_DIST, v: ACCEL * this.elapsed };
      this.swapping = true;
      void this.ctx.nav.handoff(this.ride, { before: () => carryCar(this.car) }).then(ok => { if (!ok) this.swapping = false; });
    } else if (!this.aboard) { this.phase = 'waiting'; this.distance = -HANDOFF_DIST; this.timer = 35; }
  }

  get opening() { return this.aperture; }
  get occupied() { return this.aboard; }
  dispose() { this.ctx.nav.discard(this.ride); }
}
