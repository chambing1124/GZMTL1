import * as THREE from 'three';
import type { SceneContext } from '../types';
import type { CollisionWorld } from '../../core/Collision';
import { Character, outfitFor } from '../../world/character';
import { wallSegmentsFromModel, wallSegmentsFromTriangles } from '../../world/wallColliders';

/** 体育西路 · 天环广场装配所需宿主接口 */
export interface TyxlHost {
  readonly station: string;
  readonly scene: THREE.Scene;
  readonly collision: CollisionWorld;
  readonly ctx: SceneContext;
  /** 记录天环的舱体/扶梯布局（heightAt 会用） */
  registerClerk(at: THREE.Vector3, id: number): void;
  setTianhe(state: unknown): void;
}

/**
 * 天环广场（Parc Central）装配：双壳 GLB、玻璃半透明化、石板广场、水景、
 * 树阵、家具、店员、出站箭头与四周城市建筑。
 * 注意：舱体/扶梯的高度判定仍在 StationWorld.heightAt 里（与玩家物理耦合）。
 */
export async function buildTianhePlaza(host: TyxlHost, lx: number, ez: number, front: number): Promise<void> {
        // 天环广场（街区东侧扩建区）
        try {
          const gt = await host.ctx.assets.gltf('/models/tianhe_plaza.glb');
          const th = gt.scene.clone(true);
          const TX = lx + 40, TZ = ez - front - 250;
          th.scale.set(1, 1.35, 1);   // 竖向拉伸：三层商场总高约 24m
          th.position.set(TX, 0.18, TZ);
          th.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
          host.scene.add(th);
          // 天环内墙：从 GLB 墙面网格补碰撞（原 tianhe_colliders.json 只有洞口，没有内墙）
          try {
            const segs = [
              ...wallSegmentsFromModel(th, { maxSegs: 400 }),
              ...wallSegmentsFromTriangles(th, { maxSegs: 900 }),
            ];
            for (const s of segs) host.collision.addSegment(s.ax, s.az, s.bx, s.bz);
            console.warn('[tyxl] 天环墙碰撞:', segs.length, '段');
          } catch { /* 忽略 */ }
          // 清掉天环占地范围内的原有城市建筑（避免遮挡广场）
          {
            const cx0 = TX, cz0 = TZ, R = 135;
            const hidden: THREE.Mesh[] = [];
            host.scene.traverse((o) => {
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
          host.scene.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            let q: THREE.Object3D | null = o, inTh = false;
            while (q) { if (q === th) { inTh = true; break; } q = q.parent; }
            if (inTh) return;
            const mn = (m.material as any)?.name ?? '';
            if (/tianhuan|dome/i.test(o.name) || /tianhuan|dome/i.test(mn)) m.visible = false;
          });
          const PODS = [[-38,6,10,7.5,28],[-20,24,8.5,6.5,-38],[6,27,7.5,6,-8],[28,12,7.5,5.5,52],[20,-16,6.5,5,18],[-14,-22,8,6,-24]];
          host.setTianhe({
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
          });
          // 碰撞：按导出的盒子中线加段
          const cj = await fetch('/models/tianhe_colliders.json').then(r => r.json()).catch(() => null);
          if (cj?.colliders) {
            for (const c of cj.colliders) {
              const cx = TX + (c.x0 + c.x1) / 2, cz = TZ + (c.z0 + c.z1) / 2;
              const wx = c.x1 - c.x0, wz = c.z1 - c.z0;
              if (wx >= wz) host.collision.addSegment(TX + c.x0, cz, TX + c.x1, cz);
              else host.collision.addSegment(cx, TZ + c.z0, cx, TZ + c.z1);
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
        host.scene.add(apron);
          // 连接通道（深一档的石材带）
          const road = new THREE.Mesh(
            new THREE.PlaneGeometry(Math.abs(TX - lx) - 40, 26),
            new THREE.MeshStandardMaterial({ color: 0x9a958a, roughness: 0.92 }),
          );
          road.rotation.x = -Math.PI / 2;
          road.position.set(midX, 0.05, TZ);
          road.receiveShadow = true;
          host.scene.add(road);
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
                  host.scene.add(npc);
                  host.registerClerk(npc.position, nClerk++);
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
              host.scene.add(seat);
              for (const sgn of [-1, 1]) {
                const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.46, 0.62), darkM);
                leg.position.set(fx + Math.cos(-a + Math.PI / 2) * sgn * 1.2, 0.18 + 0.23, fz + Math.sin(-a + Math.PI / 2) * sgn * 1.2);
                leg.rotation.y = -a;
                host.scene.add(leg);
              }
            } else if (i % 3 === 1) {
              // 垃圾桶
              const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.95, 12), darkM);
              bin.position.set(fx, 0.18 + 0.48, fz);
              bin.castShadow = true;
              host.scene.add(bin);
            } else {
              // 灯柱：杆 + 发光头
              const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 5.4, 10), poleM);
              pole.position.set(fx, 0.18 + 2.7, fz);
              pole.castShadow = true;
              host.scene.add(pole);
              const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), glowM);
              head.position.set(fx, 0.18 + 5.5, fz);
              host.scene.add(head);
              const lp = new THREE.PointLight(0xffe9bd, 26, 22, 1.6);
              lp.position.set(fx, 0.18 + 5.2, fz);
              host.scene.add(lp);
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
            host.scene.add(tr);
            for (let k = 0; k < 3; k++) {
              const r = (1.9 - k * 0.42) * sc;
              const lf = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leafM[(nT + k) % 3]);
              lf.position.set(
                x + Math.cos((nT + k) * 2.1) * 0.3 * sc,
                0.18 + (2.9 + k * 1.0) * sc,
                z + Math.sin((nT + k) * 2.1) * 0.3 * sc,
              );
              lf.castShadow = true;
              host.scene.add(lf);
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
            host.scene.add(m);
          }
          // 地标方向立牌
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 3.0, 8),
            new THREE.MeshStandardMaterial({ color: 0x6d6f73, metalness: 0.5, roughness: 0.4 }));
          post.position.set(TX + 6, 1.5, TZ + 84);
          host.scene.add(post);
          const boardA = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.8, 0.10),
            new THREE.MeshStandardMaterial({ color: 0x1c6b3a, roughness: 0.6 }));
          boardA.position.set(TX + 6, 3.0, TZ + 84);
          host.scene.add(boardA);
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
              host.scene.add(ring);
              // 环底发光条
              const glow = new THREE.Mesh(new THREE.TorusGeometry(r, t * 0.55, 8, 72), glowM);
              glow.rotation.x = Math.PI / 2;
              glow.position.set(cxL, y - t * 1.1, czL);
              host.scene.add(glow);
            }
            // 悬挂索
            for (let i = 0; i < 8; i++) {
              const a = (i / 8) * Math.PI * 2;
              const cableLen = 4.2;
              const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, cableLen, 6), goldM);
              cable.position.set(cxL + Math.cos(a) * 9.2, 15.4 + cableLen / 2, czL + Math.sin(a) * 9.2);
              host.scene.add(cable);
            }
            // 垂坠水晶（内外两圈）
            for (let i = 0; i < 40; i++) {
              const a = (i / 40) * Math.PI * 2;
              const rr = i % 2 === 0 ? 9.2 : 6.4;
              const yy = i % 2 === 0 ? 13.6 : 15.4;
              const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.02, 0.9, 5), glassRing);
              drop.position.set(cxL + Math.cos(a) * rr, yy - 0.55, czL + Math.sin(a) * rr);
              host.scene.add(drop);
            }
            // 灯光
            const l1 = new THREE.PointLight(0xffe6b8, 220, 46, 1.4);
            l1.position.set(cxL, 13.2, czL);
            host.scene.add(l1);
            const l2 = new THREE.PointLight(0xfff2cf, 120, 30, 1.6);
            l2.position.set(cxL, 15.0, czL);
            host.scene.add(l2);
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
          host.scene.add(basin);
          const water = new THREE.Mesh(new THREE.CylinderGeometry(10.4, 10.4, 0.12, 48), waterM);
          water.position.set(wx, 0.18 + 0.30, wz);
          host.scene.add(water);
          // 中央三层叠水
          for (let i = 0; i < 3; i++) {
            const r = 3.6 - i * 1.0;
            const d = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.9, 0.22, 36), rimM);
            d.position.set(wx, 0.18 + 0.42 + i * 0.45, wz);
            host.scene.add(d);
          }
          const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.30, 2.4, 12), waterM);
          jet.position.set(wx, 0.18 + 2.2, wz);
          host.scene.add(jet);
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
            host.scene.add(band);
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
            host.scene.add(bld);
            placed++;
          }
          console.warn('[tianhe] 周边建筑:', placed);
        }

        // 补充照明
          for (const [dx2, dz2] of [[0, 0], [-38, 6], [38, 6]]) {
            const lamp = new THREE.PointLight(0xfff2dc, 160, 60, 1.2);
            lamp.position.set(TX + dx2, 12, TZ + dz2);
            host.scene.add(lamp);
          }
        } catch (e) { console.warn('[tianhe]', e); }
}
