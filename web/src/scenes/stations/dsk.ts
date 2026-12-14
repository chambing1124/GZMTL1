import * as THREE from 'three';

/** 两栋洋楼的讲解词（三轮循环） */
export const YL_LINES = {
    A: [
      '东山洋楼 A｜1920 年代华侨住宅：底层白灰泥粗石砌基座，上两层红砖墩柱廊，阳台铁艺栏杆出挑。',
      '柱廊用两根白色爱奥尼柱贯通二三层，凹廊退进 1.2 米，是为广州湿热气候遮阳通风的做法。',
      '三层均开放：一层门厅、二层展厅、三层眺望街景；楼梯在建筑后部。',
    ],
    B: [
      '东山洋楼 B｜红砖清水墙，两个半圆凸窗从地面直升到女儿墙，是这批住宅里最讲究的采光处理。',
      '入口上方的波浪形雨篷用曲线放样做出中间下凹、两端上翘，是 1930 年代装饰艺术影响的痕迹。',
      '一至三层可经两跑楼梯登临，二层可俯瞰整条街的红砖立面。',
    ],
};
import type { SceneContext } from '../types';
import type { CollisionWorld } from '../../core/Collision';
import { Character, outfitFor } from '../../world/character';

/** 东山口洋楼建造所需宿主接口（与 CjcHost / XlHost 同构） */
/** 洋楼尺寸与楼层（heightAt 会用到） */
export interface YanglouState {
  x: number; z: number; hw: number; hd: number; floors: number[];
  stair: { x0: number; x1: number; z0: number; z1: number; top: number };
  stair2?: { x0: number; x1: number; z0: number; z1: number; base: number; top: number };
}
export interface DskHost {
  station: string;
  scene: THREE.Scene;
  collision: CollisionWorld;
  ctx: SceneContext;
  markYlSeen(which: 'A' | 'B'): number;
  setYanglou(which: 'A' | 'B', state: YanglouState): void;
}

/** 东山口两栋洋楼（1:1 尺度，含内厅、双跑楼梯与讲解 NPC） */
let ylLineA = -1;
let ylLineB = -1;

export async function buildDongshanVillas(host: DskHost, lx: number, ez: number, front: number): Promise<void> {
      try {
        const g = await host.ctx.assets.gltf('/models/dsk_yanglouA.glb');
        const yl = g.scene.clone(true);
        const s0 = 1.0;   // 1:1 真实尺度
        const bx = lx + 30, bz = ez - front - 6;      // 临街退线外，正面朝街
        yl.scale.setScalar(s0);
        // The exported facade courses span the full 12 m depth of the villa.
        // Retain their front face while clearing the furnished ground floor.
        yl.traverse(node => {
          if (/^A1_Band/.test(node.name)) {
            node.scale.z *= 0.02;
            node.position.z = 5.88;
          }
        });
        yl.position.set(bx, 0.18, bz);
        yl.rotation.y = 0;   // glTF 里正面朝 +Z，转过来面向街道
        yl.traverse((o: THREE.Object3D) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.castShadow = true; m.receiveShadow = true;
          for (const raw of (Array.isArray(m.material) ? m.material : [m.material])) {
            const mat = raw as THREE.MeshStandardMaterial;
            if (!mat || mat.userData.__yl) continue;
            mat.userData.__yl = true;
            if (mat.color) mat.color.multiplyScalar(0.72);
            mat.envMapIntensity = 0.45;
            mat.roughness = Math.max(mat.roughness ?? 0.9, 0.9);
            mat.needsUpdate = true;
          }
        });
        host.scene.add(yl);
        host.setYanglou('A', {
          x: bx, z: bz,
          hw: 6.2 * s0, hd: 5.2 * s0,
          floors: [0.18 + 4.6 * s0, 0.18 + 8.0 * s0],
          stair: { x0: bx + 2.8 * s0, x1: bx + 6.2 * s0, z0: bz + 1.2 * s0, z1: bz - 4.6 * s0, top: 0.18 + 4.6 * s0 },
        });
        // 外壳碰撞（前墙留门洞）
        const hw = 7.2 * s0, hd = 6.0 * s0;
        host.collision.addSegment(bx - hw, bz + hd, bx - 1.2 * s0, bz + hd);
        host.collision.addSegment(bx + 1.2 * s0, bz + hd, bx + hw, bz + hd);
        host.collision.addSegment(bx - hw, bz + hd, bx - hw, bz - hd);
        host.collision.addSegment(bx + hw, bz + hd, bx + hw, bz - hd);
        host.collision.addSegment(bx - hw, bz - hd, bx + hw, bz - hd);   // 后墙整段
        // 室内灯
        const lamp = new THREE.PointLight(0xffe8cd, 12, 16, 1.3);
        lamp.position.set(bx, 0.18 + 2.4, bz);
        lamp.castShadow = false;
        host.scene.add(lamp);
      } catch (e) { console.warn('[yanglouA]', e); }

      // 洋楼 B：同套做法（2 层 + 直跑楼梯）
      try {
        const gb = await host.ctx.assets.gltf('/models/dsk_yanglouB.glb');
        const yb = gb.scene.clone(true);
        const s1 = 1.0;   // 1:1 真实尺度
        const b2x = lx + 30, b2z = ez + front + 22;   // 对街（南侧退线外），与 A 隔街相望
        yb.scale.setScalar(s1);
        yb.position.set(b2x, 0.18, b2z);
        yb.rotation.y = 0;   // 南侧建筑正面朝北，面向街道
        yb.traverse((o: THREE.Object3D) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.castShadow = true; m.receiveShadow = true;
          for (const raw of (Array.isArray(m.material) ? m.material : [m.material])) {
            const mat = raw as THREE.MeshStandardMaterial;
            if (!mat || mat.userData.__yl) continue;
            mat.userData.__yl = true;
            if (mat.color) mat.color.multiplyScalar(0.74);
            mat.envMapIntensity = 0.45;
            mat.roughness = Math.max(mat.roughness ?? 0.9, 0.9);
            mat.needsUpdate = true;
          }
        });
        host.scene.add(yb);
        host.setYanglou('B', {
          x: b2x, z: b2z,
          hw: 9.0 * s1, hd: 5.5 * s1,
          floors: [0.18 + 3.8 * s1, 0.18 + 7.4 * s1, 0.18 + 10.8 * s1],
          stair: { x0: b2x + 4.8 * s1, x1: b2x + 7.0 * s1, z0: b2z + 3.6 * s1, z1: b2z - 4.8 * s1, top: 0.18 + 3.8 * s1 },
          stair2: { x0: b2x + 1.3 * s1, x1: b2x + 3.5 * s1, z0: b2z + 3.6 * s1, z1: b2z - 4.8 * s1, base: 0.18 + 3.8 * s1, top: 0.18 + 7.4 * s1 },
        });
        const lamp = new THREE.PointLight(0xffe8cd, 12, 16, 1.3);
        lamp.position.set(b2x, 0.18 + 2.2, b2z);
        host.scene.add(lamp);

        // 导览：两栋楼的讲解点
        const ayA = undefined as { x: number; z: number } | undefined;
        host.ctx.interactor.add({
          id: 'yl-a', kind: 'generic',
          position: new THREE.Vector3(ayA ? ayA.x : b2x, 0.9, (ayA ? ayA.z : b2z) + 8.5),
          radius: 4.5, needsFacing: false,
          label: () => 'E 听讲解 · 东山洋楼 A',
          onActivate: () => {
            const L = YL_LINES.A;
            const i = ++ylLineA;
            const n = host.markYlSeen('A');
            host.ctx.ui.toast(L[i % L.length], 'ok', 5200);
            host.ctx.ui.toast('已参观洋楼 ' + n + '/2', 'info', 2400);
          },
        });
        // 讲解 NPC（人形）：A 楼门前
        try {
          const npcA = new Character(outfitFor('tourist', 731), 7);
          const ax = ayA ? ayA.x : b2x, az = ayA ? ayA.z : b2z;
          npcA.position.set(ax - 2.8, 0.18, az - 9.6);
          npcA.rotation.y = 0.3;
          npcA.traverse((o: THREE.Object3D) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
          host.scene.add(npcA);
        } catch (e) { console.warn('[yl-npcA]', e); }

        host.ctx.interactor.add({
          id: 'yl-b', kind: 'generic',
          position: new THREE.Vector3(b2x, 0.9, b2z + 8.5),
          radius: 4.5, needsFacing: false,
          label: () => 'E 听讲解 · 东山洋楼 B',
          onActivate: () => {
            const L = YL_LINES.B;
            const i = ++ylLineB;
            const n = host.markYlSeen('B');
            host.ctx.ui.toast(L[i % L.length], 'ok', 5200);
            host.ctx.ui.toast('已参观洋楼 ' + n + '/2', 'info', 2400);
          },
        });

        // 讲解 NPC（人形）：B 楼门前
        try {
          const npcB = new Character(outfitFor('tourist', 977), 7);
          npcB.position.set(b2x + 2.8, 0.18, b2z + 9.6);
          npcB.rotation.y = -0.3;
          npcB.traverse((o: THREE.Object3D) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
          host.scene.add(npcB);
        } catch (e) { console.warn('[yl-npcB]', e); }
        // 外壳碰撞（前墙留门洞）
        const hwB = 9.0 * s1, hdB = 5.5 * s1;
        host.collision.addSegment(b2x - hwB, b2z - hdB, b2x - 1.35 * s1, b2z - hdB);
        host.collision.addSegment(b2x + 1.35 * s1, b2z - hdB, b2x + hwB, b2z - hdB);
        host.collision.addSegment(b2x - hwB, b2z - hdB, b2x - hwB, b2z + hdB);
        host.collision.addSegment(b2x + hwB, b2z - hdB, b2x + hwB, b2z + hdB);
        host.collision.addSegment(b2x - hwB, b2z + hdB, b2x + hwB, b2z + hdB);   // 后墙整段
        host.collision.addSegment(b2x + 4.7 * s1, b2z + 3.55 * s1, b2x + 7.0 * s1, b2z + 3.55 * s1);
      } catch (e) { console.warn('[yanglouB]', e); }

      // 老地标的蓝玻璃压透明（它挡住新楼门洞视线）
      host.scene.traverse((o: THREE.Object3D) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.name.includes('glass')) return;
        for (const raw of (Array.isArray(m.material) ? m.material : [m.material])) {
          const mat = raw as THREE.MeshStandardMaterial;
          if (!mat || !mat.color || mat.color.b <= mat.color.r + 0.05) continue;
          mat.transparent = true;
          mat.opacity = 0.32;
          mat.depthWrite = false;
          mat.needsUpdate = true;
        }
      });
}
