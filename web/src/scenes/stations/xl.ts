import { registerWalls } from '../../world/wallColliders';
import * as THREE from 'three';
import type { SceneContext } from '../types';
import type { CollisionWorld } from '../../core/Collision';
import { textBoard } from '../../world/markers';
import { Character, outfitFor } from '../../world/character';

/** 广钢遗址广场建造所需宿主接口（与 CjcHost 同构） */
export interface XlHost {
  scene: THREE.Scene;
  collision: CollisionWorld;
  ctx: SceneContext;
  /** 广场上的行人容器 */
  readonly people: unknown[];
  setLandmark(x: number, y: number, z: number): void;
  box(w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, cast?: boolean): THREE.Mesh;
}

export async function buildXilangPlaza(host: XlHost, ex: number, ez: number) {
    const sx = ex + 40, sz = ez - 95;
    const ax = sx + 18;
    const hide = new THREE.Box3(new THREE.Vector3(sx - 130, -30, ez - 255), new THREE.Vector3(sx + 130, 80, ez - 10));
    const hidden: THREE.Object3D[] = [];
    host.scene.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh || !m.geometry) return;
      m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld);
      const c = bb.getCenter(new THREE.Vector3());
      if (hide.containsPoint(c)) { m.visible = false; hidden.push(m); }
    });
    const plazaMat = new THREE.MeshStandardMaterial({ color: 0x8d897d, roughness: 0.93 });
    const plaza = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), plazaMat);
    plaza.rotation.x = -Math.PI / 2; plaza.position.set(sx, 0.12, ez - 125); plaza.receiveShadow = true; host.scene.add(plaza);
    // central visitor avenue from the street to the factory gate
    const avenueMat = new THREE.MeshStandardMaterial({ color: 0x9a958a, roughness: 0.9 });
    for (const [w, d, x, z] of [[16, 74, ax, ez - 42], [10, 26, ax, sz + 46]] as const) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), avenueMat); p.rotation.x = -Math.PI / 2; p.position.set(x, 0.16, z); p.receiveShadow = true; host.scene.add(p);
    }
    // full-scale Steel site, no scaling
    const glb = await host.ctx.assets.gltf('/assets/export/landmarks/Steel.glb');
    const site = glb.scene.clone(true);
    site.position.set(sx, 0.18, sz);
    site.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    host.scene.add(site);
    // collision: factory shell with the south collapsed entrance, columns, machines, furnaces, stoves, chimney, trestle, pond
    const c = host.collision;
    // remove stale city walls under the new plaza; only built objects should collide
    c.cutRect(sx - 135, ez - 260, sx + 135, ez - 10);   // 只剪掉广场占地内的墙段
    registerWalls(c,site,{minHeight:.35,elevatedTrim:{minY:.57,maxY:.72},minLength:.055,maxY:2.6,area:{x:sx+12,z:sz+18,radius:36}});
    const x0 = sx - 2, x1 = sx + 38, z0 = sz + 4, z1 = sz + 32;
    // The GLB plinth spans the collapsed bay, including the walkable threshold.
    // Clip only its low, width-spanning edge; keep nearby machine and column faces.
    c.cutRect(sx+10,z1-.45,sx+22,z1+.45,s=>
      Math.abs(s.bx-s.ax)>30 && (s.y1??Infinity)<.7 && (s.y0??0)>=0);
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
      sign.position.set(x, 4.35, z); sign.rotation.y = ry; host.scene.add(sign);
    };
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const bx = sx + side * 118, bz = ez - 38 - i * 34, h = 18 + ((i * 7) % 13);
        host.box(14, h, 24, bx, h / 2, bz, facade);
        c.addBox(bx,bz,14,24,0,0,h);
        for (const yy of [h * .34, h * .50, h * .66, h * .82]) {
          host.box(.12, .72, 20, bx + side * 7.03, yy, bz, win, false);
          host.box(.12, .72, 20, bx - side * 7.03, yy, bz, win, false);
        }
        host.box(14.6, .55, 24.6, bx, h + .10, bz, new THREE.MeshStandardMaterial({ color: 0x6f6a61, roughness: .9 }), false);
        const inward = -side;
        const fx = bx + inward * 7.06;
        host.box(.10, 3.0, 20.5, fx, 1.7, bz, glass, false);
        host.box(2.2, .16, 21.0, fx + inward * 1.0, 3.35, bz, new THREE.MeshStandardMaterial({ color: awning[shopIdx % awning.length], roughness: 0.85 }));
        for (const zz of [-7, -3.5, 0, 3.5, 7]) host.box(.16, 3.2, .16, fx + inward * .10, 1.8, bz + zz, rust);
        host.box(.20, .28, 21.2, fx + inward * .10, 3.10, bz, rust, false);
        shopSign(shopNames[shopIdx % shopNames.length], fx + inward * .18, bz, inward > 0 ? Math.PI / 2 : -Math.PI / 2, 8.2);
        shopIdx++;
      }
    }
    for (let i = 0; i < 7; i++) {
      const bx = sx - 96 + i * 32, h = 15 + ((i * 9) % 12);
      host.box(22, h, 16, bx, h / 2, ez - 242, facade);
      c.addBox(bx,ez-242,22,16,0,0,h);
      for (const yy of [h * .34, h * .50, h * .66, h * .82]) {
        host.box(18, .72, .12, bx, yy, ez - 233.96, win, false);
        host.box(18, .72, .12, bx, yy, ez - 250.04, win, false);
      }
      host.box(22.6, .55, 16.6, bx, h + .10, ez - 242, new THREE.MeshStandardMaterial({ color: 0x6f6a61, roughness: .9 }), false);
      const fz = ez - 233.9;
      host.box(18.5, 3.0, .10, bx, 1.7, fz, glass, false);
      host.box(19.5, .16, 2.0, bx, 3.35, fz + 1.0, new THREE.MeshStandardMaterial({ color: awning[shopIdx % awning.length], roughness: 0.85 }));
      for (const xx of [-8, -4, 0, 4, 8]) host.box(.16, 3.2, .16, bx + xx, 1.8, fz - .06, rust);
      shopSign(shopNames[shopIdx % shopNames.length], bx, fz + .15, 0, 9.0);
      shopIdx++;
    }
    // decorative low-rise warehouses/workshops fill the empty lots; solid but not part of the walkable site
    const brickMap=await host.ctx.assets.texture('/assets/textures/surfaces/T_Brick_Qing.png',{repeat:[7,3]});
    const brick = new THREE.MeshStandardMaterial({ color:0xf59c7b, map:brickMap,bumpMap:brickMap,bumpScale:.022,roughness:.9 });
    const roof = new THREE.MeshStandardMaterial({ color: 0x4e5553, roughness: 0.8, metalness: 0.25 });
    const warehouse = (cx: number, cz: number, w: number, d: number, h: number, name: string, across = false) => {
      host.box(w, h, d, cx, h / 2, cz, brick);
      host.collision.addBox(cx, cz, w, d);
      // sawtooth roof
      const n = 4, sw = w / n;
      for (let i = 0; i < n; i++) {
        const rx = cx - w / 2 + sw * (i + .5);
        const r = new THREE.Mesh(new THREE.BoxGeometry(sw * 1.18, .16, d + 1.0), roof);
        r.position.set(rx, h + .45, cz); r.rotation.z = .36; r.castShadow = true; host.scene.add(r);
      }
      host.box(w + .6, .5, .35, cx, h + .9, cz + d / 2 + .1, roof);
      // front roller door, windows, sign
      const fz = cz + d / 2 + .08;
      host.box(Math.min(5.2, w * .32), 3.1, .12, cx - w * .18, 1.62, fz, rust);
      host.box(Math.min(4.6, w * .28), .16, .18, cx - w * .18, 3.28, fz, roof, false);
      for (let yy of [h * .48, h * .66]) for (let i = 0; i < 4; i++) host.box(w * .12, .55, .10, cx - w * .30 + i * w * .18, yy, fz, glass, false);
      const st = textBoard([{ text: name, size: 44, color: '#1f1a14', weight: 700 }], 600, 120, '#d7c9a9');
      const sm = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(8.0, w * .42), 1.25), new THREE.MeshBasicMaterial({ map: st }));
      sm.position.set(cx + w * .18, h * .78, fz + .02); host.scene.add(sm);
      // side windows
      for (const side of [-1, 1]) for (let yy of [h * .45, h * .63]) host.box(.10, .55, d * .62, cx + side * (w / 2 + .03), yy, cz, glass, false);
      // roof vent
      host.box(1.5, 1.6, 1.5, cx + w * .28, h + 1.2, cz - d * .2, rust);
      if (across) host.box(w + 1.0, .35, d + 1.0, cx, .18, cz, new THREE.MeshStandardMaterial({ color: 0x8e897d, roughness: .95 }), false);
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
    for (const gx of [-6, 6]) { host.box(.5, 4.2, .5, ax + gx, 2.1, ez - 10, rust); c.addDisc(ax + gx, ez - 10, .27); }
    host.box(12.5, .40, .5, ax, 4.2, ez - 10, rust);
    const plateMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.85, metalness: 0.35 });
    host.box(8.8, 1.8, .22, ax, 5.0, ez - 10, plateMat);
    for (const bx of [-4.1, 4.1]) for (const by of [4.25, 5.75]) host.box(.16, .16, .28, ax + bx, by, ez - 9.96, rust);
    const chars = ['广', '钢', '遗', '址'];
    chars.forEach((ch, i) => {
      const tex = textBoard([{ text: ch, size: 200, color: '#d8b16a', weight: 700 }], 256, 256, 'rgba(0,0,0,0)');
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 1.45), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }));
      mesh.position.set(ax - 2.55 + i * 1.7, 5.02, ez - 9.86); host.scene.add(mesh);
      const back = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 1.45), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.35, color: 0x120a06, toneMapped: false }));
      back.position.set(ax - 2.55 + i * 1.7 - .02, 4.98, ez - 9.84); host.scene.add(back);
    });
    const subTex = textBoard([{ text: 'STEELWORKS · 260m 工业遗址广场', size: 44, color: '#c9b58c' }], 900, 96, 'rgba(0,0,0,0)');
    const sub = new THREE.Mesh(new THREE.PlaneGeometry(6.0, .64), new THREE.MeshBasicMaterial({ map: subTex, transparent: true, toneMapped: false }));
    sub.position.set(ax, 4.12, ez - 9.86); host.scene.add(sub);
    // lamps along the avenue
    for (let i = 0; i < 6; i++) {
      const lz = ez - 18 - i * 12;
      for (const gx of [-9, 9]) {
        host.box(.12, 4.2, .12, ax + gx, 2.1, lz, rust);
        host.box(1.2, .12, .12, ax + gx, 4.2, lz, rust);
      }
    }
    // plaza furnishing: heritage rails, trees, planters, benches, kiosk
    const railMat = new THREE.MeshStandardMaterial({ color: 0x3b3731, roughness: 0.55, metalness: 0.55 });
    const sleeperMat = new THREE.MeshStandardMaterial({ color: 0x4b4032, roughness: 0.9 });
    for (const rx of [-0.72, 0.72]) host.box(.10, .06, 52, ax + rx, .22, ez - 37, railMat, false);
    for (let i = 0; i < 18; i++) host.box(2.0, .06, .22, ax, .19, ez - 14 - i * 2.9, sleeperMat, false);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3e5634, roughness: 0.95 });
    const treeGeo = new THREE.SphereGeometry(1, 8, 6);
    const pitMat = new THREE.MeshStandardMaterial({ color: 0x6e6760, roughness: .95 });
    for (let i = 0; i < 6; i++) {
      for (const side of [-1, 1]) {
        const tx = ax + side * 12, tz = ez - 24 - i * 14;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.28, .36, 3.4, 8), trunkMat); trunk.position.set(tx, 1.7, tz); host.scene.add(trunk);
        host.box(2.6, .32, 2.6, tx, .16, tz, pitMat, false);
        host.box(1.9, .06, 1.9, tx, .34, tz, new THREE.MeshStandardMaterial({ color: 0x3f3528, roughness: 1 }), false);
        const crown = new THREE.Mesh(treeGeo, leafMat); crown.position.set(tx, 3.8, tz); crown.scale.set(1.8, 1.5, 1.8); host.scene.add(crown);
      }
    }
    const planterMat = new THREE.MeshStandardMaterial({ color: 0x777066, roughness: 0.9 });
    for (let i = 0; i < 4; i++) {
      const pz = ez - 26 - i * 16;
      for (const side of [-1, 1]) host.box(4.0, .55, 1.1, ax + side * 8.2, .28, pz, planterMat, false);
    }
    const benchMat = new THREE.MeshStandardMaterial({ color: 0x5d4b35, roughness: 0.9 });
    for (const [bx, bz, ry] of [[ax - 10, ez - 32, 0], [ax + 10, ez - 46, Math.PI]] as const) {
      for (const off of [-1.2, 1.2]) host.box(.10, .45, .45, bx + Math.cos(ry) * off, .23, bz - Math.sin(ry) * off, benchMat);
      host.box(3.0, .10, .62, bx, .48, bz, benchMat);
      host.box(3.0, .55, .08, bx, .78, bz - .28, benchMat);
    }
    host.box(5.2, 3.0, 3.2, ax - 24, 1.5, ez - 18, facade);
    host.box(5.8, .25, 3.8, ax - 24, 3.1, ez - 18, new THREE.MeshStandardMaterial({ color: 0x2c2a25, roughness: 0.8 }));
    // weekend market, industrial exhibits, wayfinding and a small crowd
    const canopyCols = [0x8f3f2f, 0x2f5f58, 0xa5792e, 0x4c5a36];
    for (let i = 0; i < 4; i++) {
      const mx = ax + (i % 2 ? -22 : 22), mz = ez - 34 - Math.floor(i / 2) * 15;
      const cm = new THREE.MeshStandardMaterial({ color: canopyCols[i], roughness: 0.85 });
      for (const dx of [-2.2, 2.2]) for (const dz of [-1.3, 1.3]) host.box(.10, 2.5, .10, mx + dx, 1.25, mz + dz, rust);
      host.box(5.6, .16, 3.2, mx, 2.55, mz, cm);
      host.collision.addBox(mx, mz, 5.8, 3.4);
      host.box(4.2, .75, 1.5, mx, .55, mz - .2, benchMat);
      host.box(1.1, .6, 1.1, mx - 1.5, .45, mz + .5, new THREE.MeshStandardMaterial({ color: 0x6e5434, roughness: .9 }));
      const st = textBoard([{ text: i % 2 ? '西塱旧物' : '钢城小食', size: 48, color: '#2a2119', weight: 700 }], 512, 128, '#e5d4aa');
      const sm = new THREE.Mesh(new THREE.PlaneGeometry(3.0, .75), new THREE.MeshBasicMaterial({ map: st }));
      sm.position.set(mx, 2.9, mz + 1.62); host.scene.add(sm);
    }
    // old ore cart
    const cartX = ax + 5.5, cartZ = ez - 60;
    host.box(3.2, 1.1, 1.6, cartX, 1.05, cartZ, rust);
    host.box(3.4, .18, 1.8, cartX, 1.68, cartZ, new THREE.MeshStandardMaterial({ color: 0x3b2b1f, roughness: .9 }));
    for (const dx of [-1.0, 1.0]) for (const dz of [-.75, .75]) {
      const wh = new THREE.Mesh(new THREE.CylinderGeometry(.38, .38, .14, 10), railMat);
      wh.rotation.x = Math.PI / 2; wh.position.set(cartX + dx, .55, cartZ + dz); host.scene.add(wh);
    }
    for (let i = 0; i < 8; i++) host.box(.3 + (i % 3) * .15, .3, .28, cartX - .8 + (i % 4) * .5, 1.85, cartZ + (i % 2 ? .3 : -.3), new THREE.MeshStandardMaterial({ color: 0x4a3d31, roughness: 1 }), false);
    // leaning gear + pipe stack
    const gear = new THREE.Mesh(new THREE.TorusGeometry(1.5, .18, 8, 24), rust); gear.position.set(ax - 19, 1.7, ez - 76); gear.rotation.y = .25; host.scene.add(gear);
    for (let i = 0; i < 6; i++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(.18, 2.6, .12), rust); sp.position.copy(gear.position); sp.rotation.z = i / 6 * Math.PI; host.scene.add(sp); }
    for (const [px, py, pz] of [[ax - 14, .55, ez - 86], [ax - 13.4, .85, ez - 86], [ax - 14.5, .45, ez - 86]] as const) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(.35, .35, 5.0, 12), rust); pipe.rotation.z = Math.PI / 2; pipe.position.set(px, py, pz); host.scene.add(pipe);
    }
    // physical wayfinding totems
    const totem = (tx: number, tz: number, title: string, sub: string, ry = 0) => {
      host.box(.22, 3.6, .22, tx, 1.8, tz, rust);
      const tex = textBoard([{ text: title, size: 58, color: '#1f1a14', weight: 700 }, { text: sub, size: 24, color: '#4b4032' }], 640, 220, '#ded1b4');
      const sm = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.0), new THREE.MeshBasicMaterial({ map: tex }));
      sm.position.set(tx, 3.15, tz + .13); sm.rotation.y = ry; host.scene.add(sm);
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
      host.scene.add(c); host.people.push(c);
    }
    host.setLandmark(ax, 0.18, sz + 38);
  }
