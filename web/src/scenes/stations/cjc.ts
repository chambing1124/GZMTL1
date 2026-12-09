import * as THREE from 'three';
import { swallow } from '../../core/log';
import { textBoard } from '../../world/markers';
import type { SceneContext } from '../types';
import type { CollisionWorld, Seg } from '../../core/Collision';

/**
 * 陈家祠场地建造需要宿主（StationWorld）提供的东西。
 * 这里就是"CjcHost 接口"：把原来隐式的 this 依赖显式化，后续每站按同样方式迁移。
 */
export interface CjcHost {
  readonly scene: THREE.Scene;
  readonly collision: CollisionWorld;
  readonly ctx: SceneContext;

  box(w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, cast?: boolean): THREE.Mesh;
  cjcGround(px: number, pz: number): number | null;

  /** 记录参与地面采样的宗祠网格 */
  addCjcMesh(m: THREE.Mesh): void;
  /** 侧厅（含门扇与碰撞段） */
  addSideHall(h: { leaves: THREE.Group[]; segs: Seg[]; x: number; z: number; face: number }): void;
  /** 场地中心 + 牌坊位置 */
  setCjcSite(sx: number, sz: number, gateZ: number, doorZ: number): void;
  /** 门扇与门洞碰撞段 */
  addCjcDoor(d: { pivot: THREE.Group; dir: number }, seg: Seg): void;
  /** 地标交互点位置 */
  setLandmark(x: number, y: number, z: number): void;
}


/**
 * 陈家祠 1:1 宗祠地面采样。
 * 场地不是平的（天井 0.2、厅堂台基 0.63、厅内地坪 1.1），所以按 1.5m 网格向下打一条射线并缓存。
 * 从 StationWorld 抽出来，避免主类继续膨胀。
 */
export interface CjcGroundContext {
  /** 宗祠场地中心（x,z） */
  site: THREE.Vector2;
  /** 场地前缘 z */
  plane: number;
  /** 网格采样缓存：key = ix * 1000 + iz */
  cache: Map<number, number>;
  ray: THREE.Raycaster;
  /** 参与采样的宗祠网格 */
  meshes: THREE.Mesh[];
}

const CELL = 1.5;
const NEAR_Y = 2.6;
const RAY_LEN = 2.5;

export function cjcGround(ctx: CjcGroundContext, px: number, pz: number): number | null {
  const sx = ctx.site.x, sz = ctx.site.y;
  if (!Number.isFinite(sx) || !Number.isFinite(sz) || (sx === 0 && sz === 0)) return null;   // 场地未初始化
  if (Math.abs(px - sx) > 32 || pz > ctx.plane + 10 || pz < sz - 44) return null;
  const fx = (px - (sx - 32)) / CELL, fz = (pz - (sz - 44)) / CELL;
  const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
  const a = cjcSample(ctx, ix, iz), b = cjcSample(ctx, ix + 1, iz);
  const c = cjcSample(ctx, ix, iz + 1), d = cjcSample(ctx, ix + 1, iz + 1);
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
}

export function cjcSample(ctx: CjcGroundContext, ix: number, iz: number): number {
  const key = ix * 1000 + iz;
  const hitY = ctx.cache.get(key);
  if (hitY !== undefined) return Number.isNaN(hitY) ? 0.2 : hitY;
  const x = ctx.site.x - 32 + ix * CELL, z = ctx.site.y - 44 + iz * CELL;
  ctx.ray.set(new THREE.Vector3(x, NEAR_Y, z), new THREE.Vector3(0, -1, 0));
  ctx.ray.far = RAY_LEN;
  const hit = ctx.ray.intersectObjects(ctx.meshes, false)[0];
  const y = hit ? hit.point.y : NaN;
  ctx.cache.set(key, y);
  return Number.isNaN(y) ? 0.2 : y;
}


export async function buildChenjiaciPlaza(host: CjcHost, ex: number, ez: number) {
    const sx = ex + 30, sz = ez - 82, gateZ = sz + 31.0;
    // 清掉广场用地内的城市建筑：必须"整栋"隐藏。
    // 原来按单 mesh 包围盒中心判定，楼身被隐藏、屋脊瓦中心落在框外 → 空中留下漂浮的 baked_M_RidgePanel。
    const hide = new THREE.Box3(new THREE.Vector3(sx - 66, -30, ez - 150), new THREE.Vector3(sx + 66, 60, ez - 18));
    {
      const groups = new Map<string, { meshes: THREE.Mesh[]; box: THREE.Box3 }>();
      host.scene.traverse((o) => {
        const m = o as THREE.Mesh; if (!m.isMesh || !m.geometry) return;
        const key = (m.name || '').replace(/[_\s-]?\d+$/, '') || 'anon';
        m.geometry.computeBoundingBox();
        const bb = m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld);
        let g = groups.get(key);
        if (!g) groups.set(key, (g = { meshes: [], box: new THREE.Box3() }));
        g.meshes.push(m); g.box.union(bb);
      });
      let hidden = 0;
      for (const g of groups.values()) {
        const c = g.box.getCenter(new THREE.Vector3());
        const footprintHit = g.box.max.x > hide.min.x && g.box.min.x < hide.max.x &&
          g.box.max.z > hide.min.z && g.box.min.z < hide.max.z;
        // 整栋：中心落在用地内，或与用地在水平面相交且体量不大（避免误伤整片城市合并网格）
        const size = g.box.getSize(new THREE.Vector3());
        const small = Math.max(size.x, size.z) < 90;
        if (hide.containsPoint(c) || (footprintHit && small && g.box.max.y > -1)) {
          for (const m of g.meshes) m.visible = false;
          hidden += g.meshes.length;
        }
      }
      console.warn('[cjc] 整栋隐藏城市建筑 mesh:', hidden, '组:', groups.size);
    }
    host.collision.cutRect(sx - 66, ez - 150, sx + 66, ez - 18);   // 只剪掉广场占地内的墙段
    const stone = new THREE.MeshStandardMaterial({ color: 0xa39c8e, roughness: .93 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x273a3c, roughness: .18, metalness: .3, transparent: true, opacity: .8 });
    const paving = new THREE.MeshStandardMaterial({ color: 0x8f8b80, roughness: .95 });
    const plaza = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), paving);
    plaza.rotation.x = -Math.PI / 2; plaza.position.set(sx, .12, ez - 85); plaza.receiveShadow = true; host.scene.add(plaza);
    // axial stone avenue from the street to the gate
    host.box(14, .10, 70, sx, .18, ez - 43, stone, false);
    for (let i = 0; i < 12; i++) host.box(12, .035, .18, sx, .24, ez - 14 - i * 5.6, new THREE.MeshStandardMaterial({ color: 0x6f6a60, roughness: .9 }), false);
    // full 1:1 compound, set back
    const glb = await host.ctx.assets.gltf('/assets/export/landmarks/Chenjiaci.glb');
    const site = glb.scene.clone(true);
    site.position.set(sx, .18, sz);
    site.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    host.scene.add(site);
    // 按包围盒找门扇（GateTile 不是门板）：薄、宽 0.6~2.8、高 1.8~4.6，位于门洞附近
    {
      const leaves: Array<{ m: THREE.Mesh; bb: THREE.Box3 }> = [];
      site.updateMatrixWorld(true);
      site.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.geometry) return;
        const bb = new THREE.Box3().setFromObject(m);
        const w = bb.max.x - bb.min.x, h = bb.max.y - bb.min.y, d = bb.max.z - bb.min.z;
        if (w < 0.6 || w > 2.8 || h < 1.8 || h > 4.6 || d > 0.5) return;
        const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
        if (Math.abs(cx - (sx + 0)) > 3.0 && Math.abs(cx - sx) > 3.0) return;
        if (cz < gateZ - 1.2 || cz > gateZ + 1.2) return;
        leaves.push({ m, bb });
      });
      console.warn('[cjc] 门扇候选:', leaves.length);
      let k = 0;
      for (const { m, bb } of leaves) {
        const pivot = new THREE.Vector3(k % 2 ? bb.max.x : bb.min.x, bb.min.y, (bb.min.z + bb.max.z) / 2);
        const hinge = new THREE.Group();
        hinge.position.copy(pivot);
        site.add(hinge);
        hinge.attach(m);
        hinge.rotation.y = (k % 2 ? -1 : 1) * 1.9;
        k++;
      }
    }
    // 大门两扇门板转开（原来门是关着的、碰撞却留了洞，走过去像"穿门"）
    {
      const bbAll = new THREE.Box3().setFromObject(site);
      const doorZ = bbAll.max.z;
      for (const name of ['GateTile', 'GateTile001']) {
        const o = site.getObjectByName(name);
        if (!o) continue;
        const bb = new THREE.Box3().setFromObject(o);
        const c = bb.getCenter(new THREE.Vector3());
        const pivot = new THREE.Vector3(name.endsWith('001') ? bb.max.x : bb.min.x, bb.min.y, doorZ);
        const hinge = new THREE.Group();
        hinge.position.copy(pivot);
        site.add(hinge);
        hinge.attach(o);
        hinge.rotation.y = name.endsWith('001') ? -1.85 : 1.85;
        void c;
      }
    }
    site.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) host.addCjcMesh(m); });
    // perimeter walls (restored)：单文件 GLB 里没有院墙，补回四面砖墙（视觉 + 碰撞）
    {
      const brick = new THREE.MeshStandardMaterial({ color: 0x6f6e64, roughness: .95 });
      const wallBox = (w: number, d: number, lx: number, lz: number) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, 3.2, d), brick);
        m.position.set(sx + lx, 1.78, sz + lz);
        m.castShadow = true; m.receiveShadow = true; host.scene.add(m); host.addCjcMesh(m);
      };
      for (const side of [-1, 1]) wallBox(.7, 72, side * 28, -32);
      wallBox(56, .7, 0, -70);
      // 碰撞：与视觉墙一致（门洞留在 z=+31 那道正面墙上，由下面的院墙段处理）
      const c2 = host.collision;
      for (const side of [-1, 1]) c2.addSegment(sx + side * 28, sz - 68, sx + side * 28, sz + 4);
      c2.addSegment(sx - 28, sz - 70, sx + 28, sz - 70);
    }
    // furniture-only interior (hall_interior.py no longer rebuilds the shell): lift it onto the
    // 1 m terrace and match each hall's horizontal scale
    try {
      const g = await host.ctx.assets.gltf('/assets/export/landmarks/CJC_Hall_Interior_Module.glb');
      const rooms: Array<[number, number, number]> = [[sz + 21, 22 / 24, 10 / 12], [sz - 4, 1, 1], [sz - 29, 26 / 24, 14 / 12]];
      for (const [cz, kx, kz] of rooms) {
        const m = g.scene.clone(true);
        m.position.set(sx, (host.cjcGround(sx, cz) ?? 1.1) - 0.55, cz);
        m.scale.set(kx, 1, kz);
        host.scene.add(m);
      }
    } catch (e) { swallow('cjc.interior', e); }
    // side halls: furniture-only interiors, turned to face the axis (assembly used ±90° and 1.22/0.82)
    try {
      const g = await host.ctx.assets.gltf('/assets/export/landmarks/CJC_SideHall_Interior_Module.glb');
      const spots: Array<[number, number, number]> = [[-22.5, sz + 11, Math.PI / 2], [-22.5, sz - 17, Math.PI / 2], [22.5, sz + 11, -Math.PI / 2], [22.5, sz - 17, -Math.PI / 2]];
      for (const [ox, cz, rot] of spots) {
        const m = g.scene.clone(true);
        m.position.set(sx + ox, (host.cjcGround(sx + ox, cz) ?? 0.63) - 0.39, cz);
        m.rotation.y = rot;
        m.scale.set(1.22, 0.82, 1.22);
        host.scene.add(m);
      }
    } catch (e) { swallow('cjc.sideInterior', e); }
    // 内厅照明（沿用 LSLY 已验证参数）：三座正厅各一盏 210 强度点光 + 一层半球光补底
    {
      const halls = [sz + 21, sz - 4, sz - 29];
      for (const cz of halls) {
        const lamp = new THREE.PointLight(0xfff2dc, 110, 30, 1.35);
        lamp.position.set(sx, (host.cjcGround(sx, cz) ?? 1.1) + 4.6, cz);
        lamp.castShadow = false;
        host.scene.add(lamp);
      }
      host.scene.add(new THREE.HemisphereLight(0xd6e0ee, 0x4a4038, 0.18));
    }
    // the GLB carries no lamp meshes: light each axial hall from a warm point light
    for (const cz of [sz + 21, sz - 4, sz - 29]) {
      const lamp = new THREE.PointLight(0xffd7a3, 16, 26, 1.5);
      lamp.position.set(sx, (host.cjcGround(sx, cz) ?? 0.63) + 3.0, cz);
      host.scene.add(lamp);
    }
    for (const [ox, cz] of [[-22.5, sz + 11], [-22.5, sz - 17], [22.5, sz + 11], [22.5, sz - 17]] as Array<[number, number]>) {
      const floorY = (host.cjcGround(sx + ox, cz) ?? 0.63);
      for (const dz of [-2.6, 2.6]) {
        const lamp = new THREE.PointLight(0xffd2a0, 9, 16, 1.5);
        lamp.position.set(sx + ox, floorY + 2.5, cz + dz);
        host.scene.add(lamp);
      }
    }
    // perimeter collision, with the central gate left open
    const c = host.collision;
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
      const base = (host.cjcGround(cx, cz) ?? 0.2) + 0.02, doorW = 1.16, doorH = 2.2;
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
        host.scene.add(pivot); leaves.push(pivot);
        segs.push(c.addSegment(face, hingeZ, face, cz));
      }
      host.addSideHall({ leaves, segs, x: cx, z: cz, face });
    }
    // two hinged timber leaves filling the 2.8 m arch, auto-open as the player approaches
    host.setCjcSite(sx, sz, gateZ, gateZ + 0.06);   // 场地中心 + 牌坊/门洞 z
    const doorBase = (host.cjcGround(sx, gateZ) ?? 0.22) + 0.02;   // sampled threshold
    const doorW = 1.44, doorH = 2.38 - doorBase, doorZ = gateZ + 0.06;
    
    const doorWood = new THREE.MeshStandardMaterial({ color: 0x6b3c27, roughness: .8, metalness: .08 });
    const doorTrim = new THREE.MeshStandardMaterial({ color: 0x4b2d1e, roughness: .9 });
    for (const side of [-1, 1]) {
      const hinge = sx + side * 1.42;
      const pivot = new THREE.Group(); pivot.position.set(hinge, doorBase, doorZ); host.scene.add(pivot);
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, .12), doorWood);
      leaf.position.set(-side * doorW / 2, doorH / 2, 0); leaf.castShadow = true; leaf.receiveShadow = true; pivot.add(leaf);
      for (const ox of [-.4, 0, .4]) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(.07, doorH - .16, .15), doorTrim);
        plank.position.set(-side * doorW / 2 + ox, doorH / 2, 0); pivot.add(plank);
      }
      host.addCjcDoor({ pivot, dir: -side }, host.collision.addSegment(hinge, doorZ, hinge - side * doorW, doorZ));
    }
    // 门额: the arch above the leaves stays open, so hang the name board there
    const board = textBoard([{ text: '陈氏书院', size: 104, color: '#e8d3a2', weight: 700 }], 820, 210, '#2a1a12');
    const bm = new THREE.Mesh(new THREE.PlaneGeometry(2.34, 0.6), new THREE.MeshBasicMaterial({ map: board, toneMapped: false }));
    bm.position.set(sx, 2.86, gateZ + 0.26); host.scene.add(bm);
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
    back.position.set(sx, 3.12, gateZ + 0.02); host.scene.add(back);
    host.box(3.06, .14, .16, sx, 2.43, lz, frame, false);
    host.box(3.06, .14, .16, sx, 3.87, lz, frame, false);
    host.box(.14, 1.58, .16, sx - 1.46, 3.15, lz, frame, false);
    host.box(.14, 1.58, .16, sx + 1.46, 3.15, lz, frame, false);
    for (const ry of [2.72, 3.02, 3.32, 3.62]) host.box(2.86, .07, .11, sx, ry, lz, slat, false);
    for (let i = -4; i <= 4; i++) host.box(.07, 1.42, .11, sx + i * .30, 3.15, lz, slat, false);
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
      host.box(.17, .17, .15, sx + bx * .90, by, lz, dofang, false);
      host.box(.17, .17, .15, sx + bx * .30, by, lz, dofang, false);
    }
    // physical paifang at the plaza entrance
    const red = new THREE.MeshStandardMaterial({ color: 0x8e2f24, roughness: .78 });
    const tile = new THREE.MeshStandardMaterial({ color: 0x384344, roughness: .82 });
    for (const px of [-6, -2.2, 2.2, 6]) { host.box(.42, 5.2, .42, sx + px, 2.6, ez - 28, red); c.addDisc(sx + px, ez - 28, .24); }
    for (const px of [-6, -2.2, 2.2, 6]) host.box(1.3, .35, 1.3, sx + px, .18, ez - 28, stone, false);
    host.box(13.4, .38, .55, sx, 5.35, ez - 28, red);
    host.box(13.8, .26, 2.3, sx, 5.55, ez - 28, tile);
    host.box(11.0, .24, 1.9, sx, 5.82, ez - 28, tile);
    host.box(8.0, .22, 1.5, sx, 6.06, ez - 28, tile);
    for (const px of [-5.8, 5.8]) host.box(.22, .5, .8, sx + px, 5.35, ez - 28, red);
    const plq = textBoard([{ text: '陈家祠', size: 96, color: '#e8d3a2', weight: 700 }, { text: 'CHEN CLAN ACADEMY', size: 25, color: '#c9b58c' }], 900, 260, '#2b1b17');
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 1.35), new THREE.MeshBasicMaterial({ map: plq, toneMapped: false }));
    pm.position.set(sx, 4.55, ez - 27.72); host.scene.add(pm);
    // traditional shop rows on both sides, facing the axial avenue
    const wall = new THREE.MeshStandardMaterial({ color: 0xcfc7b5, roughness: .92 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x6a3a2b, roughness: .85 });
    const signNames = ['西关茶楼', '广绣坊', '岭南木雕', '陈家祠文创', '荔湾甜品', '西关饼家', '广彩瓷庄', '老广凉茶'];
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const bx = sx + side * 52, bz = ez - 42 - i * 18;
        host.box(18, 7, 12, bx, 3.5, bz, wall);
        const rf = new THREE.Mesh(new THREE.ConeGeometry(10, 2.1, 4), tile);
        rf.rotation.y = Math.PI / 4; rf.position.set(bx, 8.05, bz); rf.scale.z = .58; host.scene.add(rf);
        const fx = bx - side * 6.05;
        for (const zz of [-4, 0, 4]) host.box(.24, 4.2, .24, fx, 2.1, bz + zz, wood);
        host.box(.12, 2.6, 10, fx - side * .06, 1.5, bz, glass, false);
        const st = textBoard([{ text: signNames[(i + (side > 0 ? 4 : 0)) % signNames.length], size: 52, color: '#f0dfb8', weight: 700 }], 640, 140, '#2c211b');
        const sm = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 1.45), new THREE.MeshBasicMaterial({ map: st }));
        sm.position.set(fx - side * .12, 4.05, bz); sm.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2; host.scene.add(sm);
        host.collision.addBox(bx, bz, 18, 12);
      }
    }
    // trees, planters, market stalls, wayfinding
    const trunk = new THREE.MeshStandardMaterial({ color: 0x4a3928, roughness: .95 });
    const leaf = new THREE.MeshStandardMaterial({ color: 0x3b5431, roughness: .95 });
    for (let i = 0; i < 5; i++) for (const side of [-1, 1]) {
      const tx = sx + side * 12, tz = ez - 36 - i * 14;
      if (Math.abs(tz - gateZ) < 8) continue;   // 大门那一排不种树（原来树长在门里）
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(.26, .34, 3.4, 8), trunk); tr.position.set(tx, 1.7, tz); host.scene.add(tr);
      const cr = new THREE.Mesh(new THREE.SphereGeometry(1.8, 8, 6), leaf); cr.position.set(tx, 4.1, tz); host.scene.add(cr);
      host.box(2.6, .3, 2.6, tx, .15, tz, stone, false);
    }
    for (let i = 0; i < 2; i++) {
      const mx = sx + (i ? -16 : 16), mz = ez - 38;
      for (const dx of [-2.5, 2.5]) for (const dz of [-1.4, 1.4]) host.box(.12, 2.4, .12, mx + dx, 1.2, mz + dz, wood);
      host.box(6.0, .16, 3.2, mx, 2.5, mz, new THREE.MeshStandardMaterial({ color: i ? 0x315b57 : 0x8f3f2f, roughness: .85 }));
      host.box(4.2, .75, 1.4, mx, .55, mz, wood);
      host.collision.addBox(mx, mz, 6.2, 3.4);
    }
    const totem = textBoard([{ text: '陈家祠 →', size: 60, color: '#2a2119', weight: 700 }, { text: 'CHEN CLAN ACADEMY', size: 24, color: '#5a4a38' }], 640, 200, '#ded1b4');
    for (const tx of [sx - 9, sx + 9]) {
      host.box(.18, 3.2, .18, tx, 1.6, ez - 22, wood);
      const tm = new THREE.Mesh(new THREE.PlaneGeometry(2.6, .8), new THREE.MeshBasicMaterial({ map: totem }));
      tm.position.set(tx, 3.0, ez - 21.86); host.scene.add(tm);
    }
    host.setLandmark(sx, 0.18, sz + 38);
  }
