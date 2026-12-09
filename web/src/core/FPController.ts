import * as THREE from 'three';
import type { Input } from './Input';
import type { CollisionWorld } from './Collision';
import { clamp, damp } from './geo';

export interface FPOptions {
  eyeHeight: number;
  radius: number;
  walkSpeed: number;
  runSpeed: number;
  sensitivity: number; // radians per pixel * 1000
  invertY: boolean;
  headBob: boolean;
}

/**
 * First-person walker at human scale: 1.60 m eye height, 1.4 m/s walk (Shift ~3.2 m/s).
 * Feet position lives in `position` (y = ground), the camera is placed at eye height.
 */
export class FPController {
  readonly position = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  readonly velocity = new THREE.Vector3();
  opts: FPOptions = {
    eyeHeight: 1.6,
    radius: 0.3,
    walkSpeed: 2.3,
    runSpeed: 4.6,
    sensitivity: 2.2,
    invertY: false,
    headBob: true,
  };
  /** Ground height lookup (flat by default). */
  heightAt: (x: number, z: number, y?: number) => number = () => 0;
  /** 可跨越的最大高度差（米）：超过就当作墙，不能走上去（原来 9m 的站台落差可以直接走上去） */
  maxStep = 0.55;
  /** 可通行坡度上限（梯度值，1.0 = 45°、2.14 = 65°）。超过按墙处理。 */
  maxSlope = 1.25;
  /** 头顶净空查询（可选）：返回头顶高度，undefined 表示不检查 */
  ceilingAt: ((x: number, z: number, y: number) => number | undefined) | null = null;
  /** Optional hard bounds (world X/Z). */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number } | null = null;
  enabled = true;
  /** Distance walked, for footstep/bob phase. */
  stride = 0;
  /** what the body is doing besides walking (riding an escalator: hand on the handrail) */
  posture: 'stand' | 'ride' | 'sit' = 'stand';
  /** seated (restaurant chair): look around, but no walking until standing up */
  seated = false;
  /** 当前脚下地面法线（斜坡/台阶用） */
  readonly groundNormal = new THREE.Vector3(0, 1, 0);
  private bob = 0;
  private crouch = 0;
  private eyeY = 1.6;

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    readonly input: Input,
    public collision: CollisionWorld | null = null,
  ) {}

  teleport(x: number, z: number, yaw = this.yaw, pitch = 0) {
    this.position.set(x, this.heightAt(x, z), z);
    this.yaw = yaw;
    this.pitch = pitch;
    this.velocity.set(0, 0, 0);
    this.eyeY = this.position.y + this.opts.eyeHeight;
    this.apply(0);
  }

  update(dt: number) {
    const o = this.opts;
    if (this.enabled) {
      const look = this.input.consumeLook();
      const k = (o.sensitivity / 1000) * 1.0;
      this.yaw -= look.x * k;
      this.pitch -= look.y * k * (o.invertY ? -1 : 1);
      this.pitch = clamp(this.pitch, -1.35, 1.35);
    } else {
      this.input.consumeLook();
    }

    const ax = this.enabled && !this.seated ? this.input.axes() : { x: 0, y: 0, run: false };
    const speed = ax.run ? o.runSpeed : o.walkSpeed;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    // forward = -Z rotated by yaw; right = +X rotated by yaw
    const fx = -sin, fz = -cos;
    const rx = cos, rz = -sin;
    const tx = (fx * ax.y + rx * ax.x) * speed;
    const tz = (fz * ax.y + rz * ax.x) * speed;
    const accel = ax.x || ax.y ? 10 : 12;
    this.velocity.x = damp(this.velocity.x, tx, accel, dt);
    this.velocity.z = damp(this.velocity.z, tz, accel, dt);

    const ox = this.position.x, oz = this.position.z;
    let nx = ox + this.velocity.x * dt;
    let nz = oz + this.velocity.z * dt;
    if (this.collision) {
      const fy = this.position.y;
      if (this.collision.crosses(ox, oz, nx, nz, o.radius, fy, 1.75)) {
        // Move and slide：先分别试 X / Z 两个分轴，能走的那一轴保留 → 贴着墙滑过去，而不是硬停
        const blockX = this.collision.crosses(ox, oz, nx, oz, o.radius, fy, 1.75);
        const blockZ = this.collision.crosses(ox, oz, ox, nz, o.radius, fy, 1.75);
        if (!blockX) { nz = oz; this.velocity.z *= 0.35; }
        else if (!blockZ) { nx = ox; this.velocity.x *= 0.35; }
        else { nx = ox; nz = oz; this.velocity.multiplyScalar(0.15); }
      }
    }
    this.position.x = nx;
    this.position.z = nz;
    if (this.collision) this.collision.resolve(this.position, o.radius);
    if (this.bounds) {
      this.position.x = clamp(this.position.x, this.bounds.minX, this.bounds.maxX);
      this.position.z = clamp(this.position.z, this.bounds.minZ, this.bounds.maxZ);
    }
    const moved = Math.hypot(this.position.x - ox, this.position.z - oz);
    const groundNow = this.heightAt(this.position.x, this.position.z, this.position.y);
    const rise = groundNow - this.position.y;
    // 坡度：中心差分估算地面梯度；陡于 maxSlope 当墙（阻止贴墙"爬"上高差）
    const e = 0.35;
    const gx = (this.heightAt(this.position.x + e, this.position.z, this.position.y) - this.heightAt(this.position.x - e, this.position.z, this.position.y)) / (2 * e);
    const gz = (this.heightAt(this.position.x, this.position.z + e, this.position.y) - this.heightAt(this.position.x, this.position.z - e, this.position.y)) / (2 * e);
    const slope = Math.hypot(gx, gz);
    this.groundNormal.set(-gx, 1, -gz).normalize();
    // 上升超过台阶上限、坡度过陡、或下落超过 2.2m（开放边缘）都按墙处理
    const blocked = moved > 1e-6 && (rise > this.maxStep || rise < -2.2 || (rise > 0.02 && slope > this.maxSlope));
    if (blocked) {
      // 面前是高于台阶上限/过陡的落差：退回原位（防止沿着 9m 站台边缘"走上去"）
      this.position.x = ox; this.position.z = oz;
      this.velocity.x = 0; this.velocity.z = 0;
    } else {
      this.stride += moved;
      this.position.y = groundNow;   // 站定/被脚本移动时也要贴地
    }
    const ceil = this.ceilingAt ? this.ceilingAt(this.position.x, this.position.z, this.position.y) : undefined;
    if (ceil !== undefined && ceil - this.position.y < 1.75) {
      // 头顶不够：站姿压低（蹲行），不阻止移动
      this.crouch = Math.max(0, 1.75 - (ceil - this.position.y));
    } else this.crouch = 0;
    this.apply(dt, moved / Math.max(dt, 1e-4));
  }

  syncView() { this.apply(0); }

  private apply(dt: number, speed = 0) {
    const o = this.opts;
    const target = this.position.y + o.eyeHeight - this.crouch;
    this.eyeY = dt > 0 ? damp(this.eyeY, target, 14, dt) : target;
    const bobAmt = o.headBob ? clamp(speed / 3.5, 0, 1) : 0;
    this.bob = dt > 0 ? damp(this.bob, bobAmt, 6, dt) : 0;
    const phase = this.stride * Math.PI * 1.25; // ~0.8 m per step
    const by = Math.abs(Math.sin(phase)) * 0.028 * this.bob;
    const bx = Math.sin(phase) * 0.012 * this.bob;
    const c = this.camera;
    c.position.set(
      this.position.x + Math.cos(this.yaw) * bx,
      this.eyeY + by,
      this.position.z - Math.sin(this.yaw) * bx,
    );
    c.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  /** Unit forward vector on the ground plane. */
  forward(out = new THREE.Vector3()) {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }
}
