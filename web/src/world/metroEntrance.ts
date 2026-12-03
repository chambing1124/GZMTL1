import * as THREE from 'three';
import { textBoard } from './markers';

/**
 * 广州地铁地面出入口（三视图对齐）：
 * 大跨度玻璃雨棚 + 多根红色钢柱 + 台阶 + 人行道铺装 + 两侧绿化带 + 临街道路边。
 * 局部坐标：正面朝 +Z（街道），底面 y=0；雨棚覆盖区 W×D，入口开在 +Z 侧。
 */
export function buildMetroEntrance(name: string, en: string): THREE.Group {
  const g = new THREE.Group();
  g.name = 'metro-entrance';
  const W = 13.0, D = 8.0, H = 3.35;        // 雨棚覆盖区
  const WELL_W = 6.6, WELL_D = 3.8;         // 楼扶梯井口

  const red = new THREE.MeshStandardMaterial({ color: 0xbe2a20, roughness: 0.5, metalness: 0.25 });
  const green = new THREE.MeshStandardMaterial({ color: 0x1d5b3a, roughness: 0.62 });
  const teal = new THREE.MeshStandardMaterial({ color: 0x2f6c78, roughness: 0.35, metalness: 0.45 });
  const canopyGlass = new THREE.MeshPhysicalMaterial({ color: 0x7fb9c8, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.42, side: THREE.DoubleSide });
  const paving = new THREE.MeshStandardMaterial({ color: 0xc9c6bd, roughness: 0.93 });
  const granite = new THREE.MeshStandardMaterial({ color: 0xb5b0a6, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x141a1c, roughness: 0.95 });
  const leaf = new THREE.MeshStandardMaterial({ color: 0x3d7a38, roughness: 0.85 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa2a4, roughness: 0.32, metalness: 0.75 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xd6ecef, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.22 });
  const tactile = new THREE.MeshStandardMaterial({ color: 0xd9b23a, roughness: 0.8 });

  const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, cast = true) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; g.add(o); return o;
  };

  // ---- 人行道铺装 + 三级台阶（含提示盲道）----
  box(W + 2.0, 0.14, D + 2.0, 0, 0.07, 0, paving);
  for (let i = 0; i < 3; i++) {
    const zz = D / 2 + 1.0 + (2 - i) * 0.42;
    box(W + 2.0 - i * 0.4, 0.12, 0.44, 0, 0.06 + i * 0.12, zz, granite);
  }
  box(W - 0.6, 0.02, 0.3, 0, 0.2, D / 2 + 1.0, tactile, false);

  // ---- 井口：下行的楼扶梯 + 不锈钢护栏 ----
  box(WELL_W, 0.08, WELL_D, 0, 0.13, -0.6, dark, false);
  const stepMat = new THREE.MeshStandardMaterial({ color: 0x2b3033, roughness: 0.75, metalness: 0.15 });
  for (let i = 0; i < 7; i++) box(WELL_W - 0.2, 0.1, 0.34, 0, 0.06 - i * 0.05, 0.9 - i * 0.34, stepMat, false);
  const railTop = (z0: number, z1: number) => {
    box(WELL_W + 0.3, 0.06, 0.06, 0, 1.02, z0, steel, false);
    for (const x of [-WELL_W / 2 - 0.1, -WELL_W / 6, WELL_W / 6, WELL_W / 2 + 0.1]) box(0.05, 1.0, 0.05, x, 0.52, z0, steel, false);
    if (z1 !== z0) box(0.06, 0.06, Math.abs(z1 - z0), 0, 1.02, (z0 + z1) / 2, steel, false);
  };
  railTop(1.15, 1.15);
  for (const sx of [-1, 1]) {
    box(0.06, 0.06, WELL_D + 0.3, sx * (WELL_W / 2 + 0.1), 1.02, -0.55, steel, false);
    for (const z of [1.0, -0.3, -1.7]) box(0.05, 1.0, 0.05, sx * (WELL_W / 2 + 0.1), 0.52, z, steel, false);
  }

  // ---- 红色钢柱：两侧各 5 根 + 斜撑（俯视图里沿长边排布）----
  const colX = [-W / 2 + 0.55, -W / 4, 0, W / 4, W / 2 - 0.55];
  for (const x of colX) {
    for (const z of [-D / 2 + 0.55, D / 2 - 0.55]) {
      box(0.18, H, 0.18, x, 0.14 + H / 2, z, red);
      box(0.3, 0.26, 0.3, x, 0.14 + 0.13, z, red);           // 柱脚
      box(0.26, 0.12, 0.26, x, 0.14 + H - 0.8, z, steel, false); // 节点板
    }
  }
  // 入口两侧的斜撑（正视图里那对 V 形）
  for (const sx of [-1, 1]) {
    const brace = box(0.12, 1.7, 0.12, sx * (W / 2 - 0.55), 0.14 + H - 1.0, D / 2 - 0.3, red, false);
    brace.rotation.z = sx * 0.55; brace.rotation.x = -0.28;
  }
  // 前后横梁
  for (const z of [-D / 2 + 0.55, D / 2 - 0.55]) box(W, 0.16, 0.16, 0, 0.14 + H - 0.08, z, red);
  // 正面主门架：两根 0.34 方柱 + 双层横梁（参考图里入口那一榀最粗）
  for (const sx of [-1, 1]) {
    box(0.34, H + 0.5, 0.34, sx * (WELL_W / 2 + 1.35), 0.14 + (H + 0.5) / 2, D / 2 - 0.55, red);
    box(0.34, 0.26, 3.4, sx * (WELL_W / 2 + 1.35), 0.14 + H + 0.12, 0, red, false);
  }

  // ---- 大跨度雨棚：中间平板 + 四周上翘边（侧视图的翼形）----
  box(W + 1.8, 0.05, D + 1.4, 0, 0.14 + H + 0.12, -0.1, canopyGlass, false);
  for (const s of [-1, 1]) {
    const eave = box(W + 1.8, 0.08, 0.9, 0, 0.14 + H + 0.2, s * (D / 2 + 0.95) - 0.1, teal, false);
    eave.rotation.x = s * 0.12;
  }
  for (const s of [-1, 1]) {
    const side = box(0.9, 0.08, D + 1.4, s * (W / 2 + 1.15), 0.14 + H + 0.2, -0.1, teal, false);
    side.rotation.z = -s * 0.12;
  }
  // 檐口竖板：前后 + 两侧，围一圈，雨棚才有厚度
  for (const s of [-1, 1]) box(W + 1.8, 0.42, 0.08, 0, 0.14 + H + 0.02, s * (D / 2 + 0.65) - 0.1, teal, false);
  for (const s of [-1, 1]) box(0.08, 0.42, D + 1.4, s * (W / 2 + 0.9), 0.14 + H + 0.02, -0.1, teal, false);

  // ---- 信号带：绿色灯箱（站名 + 线路）+ 蓝色 D 口牌 ----
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 0.62), new THREE.MeshStandardMaterial({
    map: textBoard([{ text: `地铁 Metro · ${name}`, size: 40, color: '#eef6f0', weight: 700 }, { text: `${en} · Exit D`, size: 16, color: '#bcd6c8' }], 900, 150, '#1d5b3a'),
    roughness: 0.6, emissive: 0x0d2a1a, emissiveIntensity: 0.6,
  }));
  strip.position.set(-1.2, 0.14 + H - 0.55, D / 2 - 0.34); g.add(strip);
  const lineBadge = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.4), new THREE.MeshStandardMaterial({
    map: textBoard([{ text: '地铁 1', size: 40, color: '#ffffff', weight: 700 }], 320, 120, '#b8321f'), roughness: 0.6,
  }));
  lineBadge.position.set(-4.35, 0.14 + H - 0.55, D / 2 - 0.33); g.add(lineBadge);
  box(6.5, 0.72, 0.1, -1.6, 0.14 + H - 0.55, D / 2 - 0.4, green, false);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.56), new THREE.MeshStandardMaterial({
    map: textBoard([{ text: '地铁  D', size: 42, color: '#ffffff', weight: 700 }, { text: '出入口 Entrance', size: 15, color: '#dbe6f5' }], 520, 150, '#1e4f9c'), roughness: 0.6,
  }));
  plate.position.set(3.4, 0.14 + H - 0.55, D / 2 - 0.34); g.add(plate);

  // 浅色檐底（否则从街面看雨棚底面是一整块黑）
  box(W + 1.6, 0.05, D + 1.2, 0, 0.14 + H + 0.05, -0.1, new THREE.MeshStandardMaterial({ color: 0xd3dcdd, roughness: 0.92 }), false);
  // 檐下补光
  for (const x of [-3.2, 0, 3.2]) {
    const l = new THREE.PointLight(0xeaf3f5, 2.6, 9, 1.6); l.position.set(x, 2.55, 0.4); g.add(l);
  }
  // 檐下灯带
  for (const z of [-1.5, 1.5]) box(W - 2.0, 0.05, 0.12, 0, 0.14 + H + 0.02, z, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf2f6f8, emissiveIntensity: 1.5 }), false);

  // ---- 闸机组：参考图里入口内侧一排 4 台
  for (const gx of [-2.1, -0.7, 0.7, 2.1]) {
    box(0.24, 1.02, 1.35, gx, 0.62, -1.35, new THREE.MeshStandardMaterial({ color: 0x9aa2a4, roughness: 0.4, metalness: 0.5 }));
    box(0.3, 0.06, 1.3, gx, 1.15, -1.35, new THREE.MeshStandardMaterial({ color: 0x1f4f9c, roughness: 0.5, emissive: 0x0c2a55, emissiveIntensity: 0.6 }), false);
  }
  // ---- 井口里两台上行扶梯（参考图里能看到的银色梯级与扶手）----
  for (const sx of [-1.9, 1.9]) {
    const body = box(1.15, 0.5, WELL_D - 0.3, sx, 0.02, -0.55, new THREE.MeshStandardMaterial({ color: 0xb9c0c2, roughness: 0.35, metalness: 0.6 }), false);
    body.rotation.x = -0.22;
    for (const dz of [-0.42, 0.42]) box(0.07, 0.85, WELL_D - 0.2, sx + dz, 0.55, -0.55, new THREE.MeshStandardMaterial({ color: 0x23292b, roughness: 0.6 }), false);
  }

  // ---- 绿化带：两侧长条 + 街侧短条 ----
  for (const s of [-1, 1]) {
    box(1.1, 0.3, D - 0.4, s * (W / 2 + 1.05), 0.15, -0.2, granite);
    for (let i = 0; i < 7; i++) {
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.26, 7, 6), leaf);
      h.position.set(s * (W / 2 + 1.05), 0.42, -D / 2 + 0.6 + i * ((D - 1.2) / 6));
      h.scale.set(1, 0.85, 1); h.castShadow = true; g.add(h);
    }
  }
  box(4.0, 0.3, 0.9, -W / 2 - 0.2, 0.15, D / 2 + 1.4, granite);
  for (let i = 0; i < 5; i++) {
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.24, 7, 6), leaf);
    h.position.set(-W / 2 - 1.6 + i * 0.7, 0.4, D / 2 + 1.4); h.castShadow = true; g.add(h);
  }

  // ---- 入口正面的低玻璃挡板（不是围合，保持"开放出入口"）----
  for (const sx of [-1, 1]) {
    const pw = (W - WELL_W) / 2 - 0.5;
    box(pw, 0.9, 0.05, sx * (WELL_W / 2 + 0.35 + pw / 2), 1.05, D / 2 - 0.32, glass, false);
  }

  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = m.material !== glass; m.receiveShadow = true; } });
  return g;
}
