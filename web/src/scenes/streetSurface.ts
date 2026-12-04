import * as THREE from 'three';
import { addStreetTrees, addParkedCars, addCrosswalk, addManholes, addLampPosts, addMovingCars, addTrafficLights, addStreetDressing } from '../world/streetProps';

/** 街道表面与远景轮廓楼：与具体站点无关的通用几何 */
export interface StreetHost {
  readonly scene: THREE.Scene;
  readonly station: string;
  box(w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, cast?: boolean): THREE.Mesh;
}

export interface StreetProfile {
  road: number;
  walk: number;
  setback: number;
  tree: number;
  canopy: number;
  lamp: number;
}

export interface StreetMaps {
  roadMap?: THREE.Texture;
  roadNormal?: THREE.Texture;
  roadRough?: THREE.Texture;
  walkMap?: THREE.Texture;
  walkNormal?: THREE.Texture;
  walkRough?: THREE.Texture;
}

/** 路面、人行道、道牙、斑马线（含 PBR 贴图） */
export function buildStreetSurface(host: StreetHost, ex: number, ez: number, pf: StreetProfile, maps: StreetMaps): void {
  const rw = pf.road, sw = pf.walk;
    const asphalt = new THREE.MeshStandardMaterial({ color: maps.roadMap ? 0xffffff : 0x3d4244, roughness: 0.92, metalness: 0, map: maps.roadMap ?? null, normalMap: maps.roadNormal ?? null, roughnessMap: maps.roadRough ?? null });
    // 路面往西多铺 42m：原来在 ex-2 处硬生生截断，和站厅地面接出一道"世界的尽头"
    host.box(86, 0.06, rw, ex, 0.19, ez, asphalt, false);
    // 西段人行道同步补齐：否则远处的行人站在虚空上（只有 30m 以东才有道牙）
    for (const side of [-1, 1]) {
      host.box(72, 0.16, sw, ex - 6, 0.24, ez + side * (rw / 2 + sw / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, map: maps.walkMap ?? null }), false);
    }
    // continue the road to the horizon instead of ending in mid-air
    host.box(620, 0.06, rw, ex + 340, 0.18, ez, asphalt, false);
    const roadPbr = new THREE.Mesh(new THREE.PlaneGeometry(620, rw), asphalt); roadPbr.rotation.x = -Math.PI / 2; roadPbr.position.set(ex + 340, 0.216, ez); roadPbr.receiveShadow = true; host.scene.add(roadPbr);
    // 人行道向后加宽 6m：原来只有 2m 道牙，建筑几乎贴着车道
    for (const side of [-1, 1]) {
      host.box(620, 0.13, 6, ex + 340, 0.2, ez + side * (rw / 2 + sw + 3), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, map: maps.walkMap ?? null }), false);
    }
    for (const side of [-1, 1]) {
      host.box(620, 0.16, sw, ex + 340, 0.24, ez + side * (rw / 2 + sw / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, map: maps.walkMap ?? null }), false);
      host.box(620, 0.22, 0.18, ex + 340, 0.34, ez + side * (rw / 2 + 0.08), new THREE.MeshStandardMaterial({ color: 0xd6cdb8, roughness: 0.8 }), false);
    }
    for (let i = 0; i < 8; i++) host.box(3.2, 0.02, 0.16, ex + 4 + i * 5, 0.23, ez, new THREE.MeshStandardMaterial({ color: 0xd8d3c4, roughness: 0.7 }), false);
    for (let i = 0; i < 70; i++) host.box(3.2, 0.02, 0.16, ex + 48 + i * 8, 0.23, ez, new THREE.MeshStandardMaterial({ color: 0xd8d3c4, roughness: 0.7 }), false);
}

/** 远景轮廓楼：沿街两侧每 46m 一栋剪影楼，InstancedMesh 只占 1 个 drawcall */
export function buildSkyline(host: StreetHost, ex: number, ez: number): void {
    {
      const mat = new THREE.MeshStandardMaterial({ color: 0x9a958b, roughness: 1 });
      const geo = new THREE.BoxGeometry(1, 1, 1);
      const cols: Array<{ x: number; z: number; w: number; h: number; d: number }> = [];
      for (let x = ex - 300; x <= ex + 700; x += 46) {
        for (const side of [-1, 1]) {
          if (Math.abs(x - ex) < 70) continue;           // 站体与地标附近留给细节楼
          if (host.station === 'LSLY' && side === -1) continue;   // 烈士陵园：北侧整块让给园区
          const seed = ((x % 97) + 97) % 97;
          const h = 14 + (seed % 19);
          cols.push({ x: x + (seed % 9), z: ez + side * (52 + (seed % 14)), w: 16 + (seed % 8), h, d: 14 + (seed % 6) });
        }
      }
      const inst = new THREE.InstancedMesh(geo, mat, cols.length);
      const m4 = new THREE.Matrix4();
      cols.forEach((c, i) => {
        m4.compose(new THREE.Vector3(c.x, c.h / 2, c.z), new THREE.Quaternion(), new THREE.Vector3(c.w, c.h, c.d));
        inst.setMatrixAt(i, m4);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = false; inst.receiveShadow = false;
      host.scene.add(inst);
    }
}

/** 街道家具与交通设施：斑马线、信号灯、井盖、路灯、行道树、陈设、车辆 */
export interface StreetState {
  signals: Array<{ red: THREE.MeshStandardMaterial; green: THREE.MeshStandardMaterial; offset: number }>;
  crossings: number[];
  traffic: unknown;
}

export function buildStreetFurniture(host: StreetHost, ex: number, ez: number, rw: number, sw: number, pf: StreetProfile, state: StreetState): void {
    state.crossings = [ex + 14, ex + 78, ex + 146];
    state.crossings.forEach((cx, i) => {
      addCrosswalk(host.scene, cx, ez, rw);
      const sig = addTrafficLights(host.scene, cx, ez, rw); state.signals.push({ red: sig.red, green: sig.green, offset: i * 3.1 });
    });
    addManholes(host.scene, ex, ez);
    addLampPosts(host.scene, ex, ez, 8, rw / 2 + sw * 0.55, pf.lamp);
    const treePts: Array<[number, number]> = [];
    const lampXs = Array.from({ length: 8 }, (_, i) => ex + 6 + i * pf.lamp);
    for (let i = 0; i < 20; i++) for (const side of [-1, 1]) {
      const tx = ex + 10 + i * pf.tree; if (lampXs.some((lx) => Math.abs(lx - tx) < 6.0)) continue;
      treePts.push([tx, ez + side * (rw / 2 + sw * 0.68)]);
    }
    addStreetTrees(host.scene, treePts, 11 + host.station.length, pf.canopy);
    // 街道陈设（防撞柱/长椅/垃圾桶/公交站/盲道/路名牌），六站共用
    addStreetDressing(host.scene, ex, ez, rw, pf.walk);
    // 寺院一侧（z 变小的一侧）是殿前台基，停车会压在台阶上"悬空"，XMK 只停路南
    const carSpots: Array<[number, number, number]> = [[ex + 30, ez - (rw / 2 - 2.3), Math.PI / 2], [ex + 44, ez + (rw / 2 - 2.3), -Math.PI / 2], [ex + 64, ez - (rw / 2 - 2.3), Math.PI / 2], [ex + 82, ez + (rw / 2 - 2.3), -Math.PI / 2], [ex + 112, ez - (rw / 2 - 2.3), Math.PI / 2], [ex + 130, ez + (rw / 2 - 2.3), -Math.PI / 2], [ex + 154, ez - (rw / 2 - 2.3), Math.PI / 2], [ex + 172, ez + (rw / 2 - 2.3), -Math.PI / 2]];
    addParkedCars(host.scene, host.station === 'XMK' ? carSpots.filter((p) => p[1] > ez) : carSpots);
    state.traffic = addMovingCars(host.scene, ex, ez, rw, 11);
}
