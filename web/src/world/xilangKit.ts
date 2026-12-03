import * as THREE from 'three';
import { textBoard } from '../world/markers';

const mat = (c: number, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return o;
};
const sign = (zh: string, en: string, w = 6, h = 0.8, bg = '#2f6152') => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: textBoard([{ text: zh, size: 84, color: '#f6f2e2', weight: 700 }, { text: en, size: 24, color: '#cfe0d6' }], 1024, 220, bg), roughness: 0.65 }));

/** Xilang's low, open, green-roofed terminus: deliberately different from Chenjiaci's grey hall. */
export function buildXilangTerminal(): THREE.Group {
  const g = new THREE.Group();
  const cream = mat(0xe8dfca), green = mat(0x48575c), dark = mat(0x2f3538), glass = new THREE.MeshPhysicalMaterial({ color: 0x7fa9b5, roughness: 0.12, transparent: true, opacity: 0.55, transmission: 0.35 });
  g.add(box(34, 0.4, 14, 0, 0.2, 0, mat(0x8c6a52)));
  g.add(box(30, 5.2, 10, 0, 2.8, 0, cream));
  g.add(box(30, 1.0, 0.24, 0, 0.7, 5.04, mat(0x8f5b47)));
  for (const x of [-11, -5, 1, 7]) g.add(box(0.16, 3.2, 0.16, x, 2.4, 5.08, mat(0x7a513f)));
  for (const x of [-12, -6, 6, 12]) g.add(box(0.55, 5.0, 0.55, x, 2.7, 4.9, green));
  g.add(box(31, 0.25, 10.5, 0, 5.5, 0, dark));
  const roofL = box(32, 0.28, 6.2, 0, 6.0, -3.0, green); roofL.rotation.x = -0.25; g.add(roofL);
  const roofR = box(32, 0.28, 6.2, 0, 6.0, 3.0, green); roofR.rotation.x = 0.25; g.add(roofR);
  g.add(box(33, 0.35, 0.42, 0, 6.7, 0, mat(0x9f6a47)));
  const title = sign('花地湾花市', 'HUADI FLOWER MARKET', 9, 1.1, '#2f4f60'); title.position.set(0, 4.5, 5.06); g.add(title);
  const terminus = sign('花地大道南 · 社区中心', 'HUADI AVE S · COMMUNITY', 7, 0.6, '#9c5b3d'); terminus.position.set(0, 3.55, 5.08); g.add(terminus);
  // glass front and doors
  for (const x of [-9, -3, 3, 9]) g.add(box(4.2, 2.4, 0.08, x, 1.7, 5.05, glass));
  for (const x of [-4.6, 4.6]) g.add(box(2.2, 2.8, 0.12, x, 1.5, 5.1, dark));
  // planter boxes and a clock
  for (const x of [-15, 15]) {
    g.add(box(3.4, 0.7, 2.2, x, 0.35, 4.0, mat(0x9a7a58)));
    for (let i = 0; i < 6; i++) { const f = new THREE.Mesh(new THREE.IcosahedronGeometry(0.35, 0), mat([0xd98273, 0xe4c25e, 0xb6c98d][i % 3])); f.position.set(x - 1.3 + i * 0.5, 0.9, 3.6 + (i % 2) * 0.4); g.add(f); }
  }
  const clock = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.12, 20), dark); clock.rotation.x = Math.PI / 2; clock.position.set(0, 3.15, 5.1); g.add(clock);
  return g;
}

/** Flower-market stalls: Xilang sits by the Huadi nursery/flower district. */
export function buildFlowerMarket(): THREE.Group {
  const g = new THREE.Group();
  for (const [x, z, c] of [[-12, 26, 0xd56d55], [12, 28, 0x4f8a72], [13, 36, 0xd5a34b]] as const) {
    const stall = new THREE.Group(); stall.position.set(x, 0, z);
    stall.add(box(4.2, 0.8, 2.2, 0, 0.4, 0, mat(0x9b7654)));
    for (const dx of [-1.8, 1.8]) for (const dz of [-0.9, 0.9]) stall.add(box(0.1, 2.2, 0.1, dx, 1.4, dz, mat(0x6b5a4a)));
    stall.add(box(4.8, 0.18, 2.8, 0, 2.5, 0, mat(c)));
    for (let i = 0; i < 8; i++) { const f = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 0), mat([0xd85f64, 0xe4c15c, 0xb3cf86, 0xd9a1c5][i % 4])); f.position.set(-1.5 + (i % 4) * 0.9, 1.0 + Math.floor(i / 4) * 0.35, 0.4); stall.add(f); }
    const s = sign('花市', 'FLOWERS', 2.6, 0.45, '#486b59'); s.position.set(0, 2.1, 1.42); stall.add(s);
    g.add(stall);
  }
  return g;
}

/** Green steel canopy over the open-air terminus platform. */
export function buildPlatformCanopy(): THREE.Group {
  const g = new THREE.Group();
  const steel = mat(0x526b73), roof = new THREE.MeshPhysicalMaterial({ color: 0xd7e4e6, roughness: 0.2, transparent: true, opacity: 0.55, transmission: 0.25 });
  for (const x of [-11, 11]) for (const z of [-21, -15, -11]) g.add(box(0.24, 4.6, 0.24, x, -7.6, z, steel));
  for (const z of [-21, -15, -11]) g.add(box(23, 0.18, 0.22, 0, -5.3, z, steel));
  g.add(box(24, 0.12, 12.5, 0, -5.1, -16.5, roof));
  return g;
}
