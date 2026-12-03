import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { textBoard } from './markers';
import { contactShadow, gableRoof } from './cartoonKit';

const mat = (c: number, r = 0.82, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
  const o = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.07), m);
  o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return o;
};
const plane = (w: number, h: number, x: number, y: number, z: number, tex: THREE.Texture) => {
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 }));
  o.position.set(x, y, z); return o;
};

/** Guangxiao Temple: timber gate, blue-green upturned roof, gold ridge, lanterns, lions and a pagoda. */
export function makeGuangxiao(): THREE.Group {
  const g = new THREE.Group(); g.name = 'Guangxiao Temple'; g.add(contactShadow(30, 18));
  const wood = mat(0x7a4c2e), woodDark = mat(0x4a2f1f), stone = mat(0xb9b3a5), cream = mat(0xe4d8c0);
  const tile = mat(0x3f6872), gold = mat(0xc9a24f, 0.5, 0.15), red = mat(0x8f3028), dark = mat(0x26221e);
  g.add(box(26, 0.45, 13, 0, 0.22, 0, stone));
  for (let i = 0; i < 3; i++) g.add(box(15 - i * 1.4, 0.18, 0.8, 0, 0.12 + i * 0.18, 6.1 + i * 0.4, cream));
  // timber front: five bays, central doors
  for (const x of [-9.2, -5.2, 0, 5.2, 9.2]) g.add(box(0.55, 5.4, 0.6, x, 2.7, 3.2, woodDark));
  g.add(box(19.2, 4.8, 0.55, 0, 2.6, 3.0, wood));
  for (const x of [-6.6, -2.4, 2.4, 6.6]) {
    g.add(box(3.4, 3.9, 0.18, x, 2.2, 3.34, red));
    for (let i = 0; i < 4; i++) g.add(box(0.08, 3.1, 0.1, x - 1.3 + i * 0.85, 2.2, 3.45, woodDark));
  }
  g.add(box(21.4, 0.5, 0.9, 0, 5.1, 3.2, cream));
  // deep eaves and upturned corners
  for (const s of [-1, 1]) { const slope = box(23, 0.22, 5.0, 0, 6.55, 1.2 + s * 1.9, tile); slope.rotation.x = s * -0.42; g.add(slope); }
  for (const s of [-1, 1]) {
    g.add(box(10.6, 0.18, 3.0, s * 5.2, 6.0, 4.5, tile));
    const tip = box(1.1, 0.2, 0.7, s * 10.2, 6.2, 4.5, tile); tip.rotation.z = s * 0.18; g.add(tip);
  }
  // tile courses and raised ridge with gold jewels
  g.add(box(23.2, 0.38, 0.42, 0, 7.85, 1.2, gold));
  for (const x of [-10.8, 0, 10.8]) { const orb = new THREE.Mesh(new THREE.SphereGeometry(x === 0 ? 0.35 : 0.24, 10, 8), gold); orb.position.set(x, 8.2, 1.2); g.add(orb); }
  // deep timber porch: six columns and bracket sets
  for (const x of [-8.2, -5.0, -1.7, 1.7, 5.0, 8.2]) {
    g.add(box(0.34, 3.1, 0.34, x, 1.65, 4.1, woodDark));
    g.add(box(1.2, 0.24, 0.55, x, 3.35, 4.0, mat(0x3f6872)));
    g.add(box(0.9, 0.18, 0.42, x, 3.58, 4.0, gold));
  }
  for (let i = -8; i <= 8; i++) g.add(box(0.16, 0.3 + (Math.abs(i) % 3) * 0.12, 0.22, i * 1.3, 7.7, 1.2, i % 3 ? tile : gold));
  // ridge ornaments
  for (const x of [-10.5, 10.5]) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.2, 4), gold); c.position.set(x, 8.3, 1.2); g.add(c); }
  for (const x of [-3.3, 3.3]) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), red); l.scale.y = 1.3; l.position.set(x, 3.9, 4.75); g.add(l);
    g.add(box(0.1, 0.7, 0.1, x, 4.55, 4.75, gold));
  }
  const tex = textBoard([{ text: '光孝寺', size: 118, color: '#e7c76e', weight: 700, font: "'KaiTi','STKaiti',serif" }, { text: 'GUANGXIAO TEMPLE', size: 26, color: '#c9b07a' }], 1024, 260, '#20201d');
  g.add(plane(5.0, 1.3, 0, 5.0, 3.55, tex));
  // lions
  for (const x of [-5.6, 5.6]) {
    g.add(box(1.0, 0.65, 1.2, x, 0.35, 5.4, stone));
    g.add(box(0.62, 0.9, 0.8, x, 1.1, 5.4, stone));
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 8), stone); head.position.set(x, 1.75, 5.3); g.add(head);
  }
  // seven-tier pagoda behind the gate
  const px = 8.4, pz = -4.0;
  g.add(box(4.4, 0.9, 4.4, px, 0.45, pz, stone));
  for (let i = 0; i < 7; i++) {
    const r = 1.75 - i * 0.17, y = 1.1 + i * 1.55;
    const b = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.8, r, 1.15, 8), red); b.position.set(px, y, pz); g.add(b);
    const rr = new THREE.Mesh(new THREE.ConeGeometry(r + 0.5, 0.55, 8), tile); rr.position.set(px, y + 0.8, pz); g.add(rr);
  }
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.5, 8), gold); spire.position.set(px, 12.4, pz); g.add(spire);
  // walled compound: side halls, rear hall and courtyards
  for (const s of [-1, 1]) {
    g.add(box(4.2, 4.6, 12, s * 8.0, 2.3, -7.5, wood));
    const sr = gableRoof(4.6, 13, 1.3, 0x3f6872); sr.rotation.y = Math.PI / 2; sr.position.set(s * 8.0, 4.6, -7.5); g.add(sr);
    g.add(box(2.2, 3.2, 10, s * 4.4, 1.6, -6.5, woodDark));
  }
  g.add(box(15, 14, 8, 0, 7, -4.0, wood));
  const rear = gableRoof(16.5, 9.5, 2.8, 0x3f6872); rear.position.set(0, 14, -4.0); g.add(rear);
  g.add(box(17, 0.4, 0.7, 0, 15.0, -4.0, cream));
  for (const s of [-1, 1]) g.add(box(0.8, 2.2, 24, s * 12.0, 1.1, -7, stone));
  for (const s of [-1, 1]) g.add(box(1.2, 1.4, 15, s * 11.0, 0.7, -9, stone));
  for (const z of [-6, -11]) g.add(box(17, 0.06, 4, 0, 0.03, z, mat(0x7b8d63)));
  for (const sx of [-11.5, 11.5]) {
    g.add(box(0.7, 3.4, 0.7, sx, 1.7, 2.0, woodDark));
    for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.IcosahedronGeometry(2.0 - i * 0.2, 1), mat(0x4d6d3e)); c.position.set(sx, 4.2 + i * 0.8, 2.0); g.add(c); }
  }
  return g;
}

/** Guangzhou Uprising Martyrs' Park paifang: grey granite piers, red bars, orange tile coping. */
export function makeMartyrsGate(): THREE.Group {
  const g = new THREE.Group(); g.name = 'Martyrs Park gate'; g.add(contactShadow(28, 14));
  const stone = mat(0x8b8d86), stone2 = mat(0x777970), red = mat(0xa9342b), orange = mat(0xc36a35), ochre = mat(0xd0a05b), dark = mat(0x2c2924), cream = mat(0xe4d8c0);
  g.add(box(26, 0.5, 9, 0, 0.25, 0, stone));
  for (let i = 0; i < 3; i++) g.add(box(14 - i * 0.8, 0.16, 1.0, 0, 0.12 + i * 0.2, 4.6 + i * 0.35, stone2));
  for (const x of [-9.4, -3.4, 3.4, 9.4]) {
    g.add(box(1.7, 0.55, 1.7, x, 0.28, 0, stone2));
    g.add(box(1.25, 8.4, 1.25, x, 4.45, 0, stone));
    g.add(box(1.65, 0.35, 1.65, x, 8.75, 0, stone2));
    for (let k = 0; k < 3; k++) g.add(box(1.35, 0.14, 1.35, x, 6.3 + k * 0.55, 0, red));
  }
  g.add(box(20.6, 1.0, 0.95, 0, 6.7, 0, stone));
  g.add(box(20.6, 0.55, 0.75, 0, 7.35, 0, red));
  // red open-bar gates, no opaque slab
  for (const x of [-6.4, 0, 6.4]) {
    for (const sx of [-2.45, 2.45]) g.add(box(0.2, 4.0, 0.2, x + sx, 2.2, 0.5, red));
    g.add(box(5.1, 0.2, 0.2, x, 4.15, 0.5, red));
    g.add(box(5.1, 0.2, 0.2, x, 0.55, 0.5, red));
    for (let i = 0; i < 8; i++) g.add(box(0.11, 3.6, 0.11, x - 2.1 + i * 0.6, 2.1, 0.5, dark));
  }
  // short wings, ochre roundels
  for (const s of [-1, 1]) {
    g.add(box(3.8, 3.4, 0.6, s * 12.0, 1.95, 0.2, stone));
    const med = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.18, 18), ochre);
    med.rotation.x = Math.PI / 2; med.position.set(s * 12.0, 2.1, 0.55); g.add(med);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.2, 18), mat(0x9c4a32));
    inner.rotation.x = Math.PI / 2; inner.position.set(s * 12.0, 2.1, 0.6); g.add(inner);
  }
  // orange glazed-tile coping, upturned ends
  for (const [x, w] of [[-9.4, 3.2], [-3.4, 5.2], [3.4, 5.2], [9.4, 3.2], [-12, 4.6], [12, 4.6]] as const) {
    g.add(box(w, 0.3, 2.0, x, 9.0, 0, orange));
    g.add(box(w + 0.4, 0.18, 2.2, x, 9.2, 0, mat(0x9c4a32)));
  }
  g.add(box(25.5, 0.32, 2.3, 0, 9.08, 0, orange));
  g.add(box(25.8, 0.16, 2.5, 0, 9.28, 0, mat(0x9c4a32)));
  for (const s of [-1, 1]) { const tip = box(1.4, 0.3, 1.5, s * 13.4, 9.4, 0, orange); tip.rotation.z = s * 0.28; g.add(tip); }
  const tex = textBoard([{ text: '广州起义烈士陵园', size: 82, color: '#3b3126', weight: 700, font: "'KaiTi','STKaiti',serif" }, { text: 'MARTYRS PARK', size: 22, color: '#6c5b47' }], 1024, 220, '#d8ceba');
  g.add(plane(6.2, 1.15, 0, 6.95, 0.5, tex));
  // memorial hall, obelisk and lake behind the gate
  g.add(box(13, 0.35, 10, 0, 0.2, -15, stone2));
  g.add(box(11, 5.8, 7, 0, 3.1, -15, cream));
  for (const x of [-4.2, -1.4, 1.4, 4.2]) g.add(box(0.45, 4.8, 0.45, x, 2.8, -11.4, cream));
  const ped = new THREE.Mesh(new THREE.ConeGeometry(7.6, 2.6, 4), cream); ped.rotation.y = Math.PI / 4; ped.position.set(0, 7.3, -11.2); ped.scale.z = 0.35; g.add(ped);
  g.add(box(13.5, 0.7, 1.2, 0, 7.0, -10.9, cream));
  const tri = new THREE.Mesh(new THREE.ConeGeometry(7.4, 3.2, 3), cream); tri.rotation.y = Math.PI / 2; tri.position.set(0, 8.6, -10.9); tri.scale.z = 0.18; g.add(tri);
  g.add(box(4.6, 1.2, 4.6, 0, 0.6, -31, stone));
  const ob = box(2.4, 28, 2.4, 0, 14.0, -31, cream); g.add(ob);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(1.5, 5.0, 4), cream); tip.position.set(0, 30.5, -31); g.add(tip);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 16), new THREE.MeshStandardMaterial({ color: 0x4f8da0, roughness: 0.08, metalness: 0.25 })); pool.rotation.x = -Math.PI / 2; pool.position.set(0, 0.06, -22); g.add(pool);
  const lake = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), new THREE.MeshStandardMaterial({ color: 0x4f8da0, roughness: 0.12, metalness: 0.2 })); lake.rotation.x = -Math.PI / 2; lake.position.set(11, 0.05, -20); g.add(lake);
  g.add(box(4, 0.08, 28, 0, 0.04, -16, mat(0xcfc6b4)));
  return g;
}

/** Dongshankou red-brick villa with grey stone arches, corner tower and roof parapet. */
export function makeVilla(): THREE.Group {
  const g = new THREE.Group(); g.name = 'Dongshankou villa'; g.add(contactShadow(20, 18));
  const brick = mat(0x9c5140), stone = mat(0x98978e), cream = mat(0xe6dbc6), dark = mat(0x23343a), red = mat(0x8f3b31);
  g.add(box(12, 0.5, 12, 0, 0.25, 0, stone));
  g.add(box(10, 9.5, 8.5, -0.5, 4.75, 0, brick));
  // grey stone arcade wing (the pair in the reference)
  g.add(box(5.6, 9.0, 8.4, -8.2, 4.7, 0, stone));
  g.add(box(5.9, 0.5, 8.8, -8.2, 9.3, 0, cream));
  for (const y of [2.2, 5.4, 8.0]) {
    for (const x of [-9.9, -7.4, -4.9]) {
      g.add(box(1.9, 2.5, 0.16, x, y, 4.25, dark));
      const a = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.18, 8, 16, Math.PI), stone); a.position.set(x, y + 1.15, 4.3); g.add(a);
      for (let i = -2; i <= 2; i++) g.add(box(0.09, 0.8, 0.09, x + i * 0.4, y - 0.5, 4.42, cream));
    }
  }
  // corner tower
  g.add(box(4.6, 11.5, 4.6, 4.4, 5.75, 3.2, brick));
  g.add(box(4.9, 0.5, 4.9, 4.4, 11.6, 3.2, stone));
  // grey stone base and banding
  g.add(box(10.4, 1.3, 8.9, -0.5, 0.65, 0, stone));
  for (const y of [3.4, 6.8]) g.add(box(10.2, 0.25, 8.7, -0.5, y, 0, stone));
  // front door and windows
  g.add(box(1.8, 2.8, 0.2, -2.4, 1.7, 4.3, dark));
  g.add(box(2.3, 0.3, 0.3, -2.4, 3.2, 4.4, stone));
  for (const x of [-4.1, 0.6]) for (const y of [2.2, 5.2, 8.2]) {
    g.add(box(1.35, 1.9, 0.16, x, y, 4.3, cream));
    g.add(box(1.05, 1.6, 0.08, x, y, 4.42, dark));
    g.add(box(0.1, 1.6, 0.1, x, y, 4.46, red));
  }
  // arched balconies on the corner tower
  for (const y of [4.2, 7.6]) {
    g.add(box(4.4, 0.25, 1.8, 4.4, y, 5.6, stone));
    for (let i = -2; i <= 2; i++) g.add(box(0.12, 0.85, 0.12, 4.4 + i * 0.85, y + 0.45, 6.3, cream));
    g.add(box(4.3, 0.12, 0.12, 4.4, y + 0.9, 6.3, cream));
    const arch = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.22, 8, 18, Math.PI), stone);
    arch.position.set(4.4, y + 1.5, 5.55); g.add(arch);
    g.add(box(1.9, 2.4, 0.1, 4.4, y + 1.2, 5.5, dark));
  }
  // parapet and curved pediment
  for (const x of [-4.6, 4.6]) g.add(box(0.25, 1.0, 8.6, x, 9.9, 0, stone));
  g.add(box(10.0, 1.0, 0.25, -0.5, 9.9, 4.1, stone));
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.35, 18, 1, false, 0, Math.PI), stone);
  ped.rotation.z = Math.PI / 2; ped.position.set(4.4, 12.0, 3.2); g.add(ped);
  const cart = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.18, 16), stone); cart.rotation.x = Math.PI / 2; cart.position.set(4.4, 11.9, 5.55); g.add(cart);
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.2, 16), mat(0x7d6a52)); inner.rotation.x = Math.PI / 2; inner.position.set(4.4, 11.9, 5.65); g.add(inner);
  g.add(box(15, 1.1, 0.5, 0, 0.55, 6.2, cream));
  return g;
}

/** Parc Central / Tianhuan Plaza: twin glass domes with gold lattice and a sunken garden. */
export function makeTianhuan(): THREE.Group {
  const g = new THREE.Group(); g.name = 'Tianhuan Plaza'; g.add(contactShadow(36, 22));
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x6fa9b4, roughness: 0.08, metalness: 0.05, transparent: true, opacity: 0.62, envMapIntensity: 1.2 });
  const gold = mat(0xc6a25e, 0.38, 0.35), cream = mat(0xece2d1), green = mat(0x557348), dark = mat(0x2e383c);
  g.add(box(30, 0.35, 18, 0, 0.18, 0, cream));
  for (const sx of [-8.0, 8.0]) {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(7.2, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2), glass);
    dome.scale.set(1.25, 1.08, 0.95); dome.position.set(sx, 0.4, 0); g.add(dome);
    // gold rings following the dome
    for (let i = 1; i <= 5; i++) {
      const t = i / 6, y = 0.4 + Math.sin(t * Math.PI / 2) * 5.9, r = Math.cos(t * Math.PI / 2) * 8.6 + 0.15;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.09, 5, 40), gold); ring.rotation.x = Math.PI / 2; ring.position.set(sx, y, 0); g.add(ring);
    }
    const rim = new THREE.Mesh(new THREE.TorusGeometry(8.4, 0.28, 8, 36), cream); rim.rotation.x = Math.PI / 2; rim.position.set(sx, 0.45, 0); g.add(rim);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 3.1, 0.8, 20), green); cap.position.set(sx, 6.3, 0); g.add(cap);
    // white curved wing canopy over the glass shell
    const wing = new THREE.Mesh(new THREE.SphereGeometry(9.4, 36, 12, 0, Math.PI * 1.25, 0, Math.PI / 2), mat(0xf2efe6, 0.45, 0.05));
    wing.scale.set(1.45, 0.58, 1.0); wing.position.set(sx, 0.55, 0); wing.rotation.y = sx < 0 ? 0.28 : -0.28; g.add(wing);
    for (const dz of [-5.2, 5.2]) g.add(box(0.18, 3.4, 0.18, sx + dz * 0.9, 2.1, dz, gold));
    // glazed two-storey retail base under each shell
    g.add(box(10.2, 3.0, 7.2, sx, 1.6, 0.5, cream));
    g.add(box(9.6, 2.4, 0.16, sx, 1.5, 4.15, dark));
    for (let i = -3; i <= 3; i++) g.add(box(0.12, 2.4, 0.24, sx + i * 1.35, 1.5, 4.25, gold));
    g.add(box(3.0, 2.2, 0.2, sx - 2.4, 1.2, 4.3, glass));
    g.add(box(3.0, 2.2, 0.2, sx + 2.4, 1.2, 4.3, glass));
    g.add(box(4.6, 0.22, 2.4, sx, 3.0, 6.4, cream));
    for (const dz of [-1.0, 1.0]) g.add(box(0.18, 2.9, 0.18, sx + 2.0, 1.5, 6.4 + dz, gold));
  }
  g.add(box(6.2, 0.2, 7.8, 0, 0.12, 2.2, dark));
  const water = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 6.4), new THREE.MeshStandardMaterial({ color: 0x4f8d9c, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.8 }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, 0.26, 2.2); g.add(water);
  const tex = textBoard([{ text: '天环广场', size: 112, color: '#f1e5c9', weight: 700 }, { text: 'PARC CENTRAL', size: 32, color: '#cfc2a2' }], 1024, 240, '#2f4c43');
  g.add(plane(5.4, 1.3, 0, 3.8, 7.2, tex));
  for (const sx of [-13, 13]) {
    g.add(box(4.6, 0.5, 1.4, sx, 0.25, 7.0, gold));
    for (let i = 0; i < 3; i++) { const t = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8, 1), green); t.position.set(sx + i * 1.1, 0.9, 7.0); g.add(t); }
  }
  return g;
}

/** Xilang Steelworks: rusted blast furnace, gantry, diagonal conveyor, brick workshop, chimneys. */
export function makeXilangSteel(): THREE.Group {
  const g = new THREE.Group(); g.name = 'Xilang Steelworks'; g.add(contactShadow(32, 20));
  const brick = mat(0x8f4f3d), rust = mat(0x774b38, 0.7, 0.25), steel = mat(0x4c5355, 0.55, 0.4), dark = mat(0x2c302f);
  const concrete = mat(0xa59d8e), cream = mat(0xcfc3ae), green = mat(0x4f6b3f);
  g.add(box(28, 0.45, 16, 0, 0.22, 0, concrete));
  // brick workshop
  g.add(box(16, 7, 9, -4, 3.5, -2.8, brick));
  for (let i = 0; i < 5; i++) for (const y of [2.0, 4.9]) g.add(box(1.8, 1.2, 0.14, -10 + i * 3.0, y, 1.75, dark));
  const roof = gableRoof(16.4, 9.4, 1.8, 0x5e554a); roof.position.set(-4, 7, -2.8); g.add(roof);
  for (let i = 0; i < 4; i++) { const saw = box(3.2, 0.18, 4.0, -8.0 + i * 3.1, 8.0, -2.8, rust); saw.rotation.z = -0.35; g.add(saw); }
  // blast furnace on gantry legs
  const fx = 5.5, fz = -1.5;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = box(0.4, 23, 0.4, fx + sx * 2.5, 11.5, fz + sz * 2.0, steel); leg.rotation.z = -sx * 0.16; leg.rotation.x = sz * 0.1; g.add(leg);
    for (let k = 0; k < 4; k++) g.add(box(5.6, 0.18, 0.18, fx, 2.0 + k * 4.2, fz + sz * 2.0, steel));
  }
  const furnace = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 3.0, 13.5, 14), rust); furnace.position.set(fx, 7.2, fz); g.add(furnace);
  const bosh = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.0, 1.6, 14), steel); bosh.position.set(fx, 5.2, fz); g.add(bosh);
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.1, 12.0, 14), rust); upper.position.set(fx, 20.0, fz); g.add(upper);
  const throat = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.3, 3.0, 14), steel); throat.position.set(fx, 27.0, fz); g.add(throat);
  // elevated rail/conveyor viaduct behind the works
  for (let i = 0; i < 5; i++) g.add(box(1.0, 5.0, 1.0, -10 + i * 6, 2.5, 6.0, concrete));
  g.add(box(30, 0.8, 2.2, 2, 5.4, 6.0, rust));
  for (let i = 0; i < 10; i++) g.add(box(0.18, 1.2, 0.18, -11 + i * 3.1, 6.2, 5.0, steel));
  g.add(box(30, 0.14, 0.18, 2, 6.8, 5.0, steel));
  g.add(box(30, 0.14, 0.18, 2, 6.8, 7.0, steel));
  g.add(box(6.4, 0.3, 6.4, fx, 13.5, fz, steel));
  for (let i = 0; i < 4; i++) g.add(box(6.6, 0.12, 0.12, fx, 13.8 + 0.0, fz - 3.2 + i * 2.1, steel));
  const stove = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 9.0, 12), rust); stove.rotation.z = Math.PI / 2; stove.position.set(-2.0, 3.8, fz - 4.2); g.add(stove);
  // diagonal conveyor
undefined  // twin chimneys
  for (const sx of [10.0, 12.8]) {
    const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.05, 18, 14), brick); ch.position.set(sx, 9, -5.2); g.add(ch);
    for (let i = 1; i <= 5; i++) { const band = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.9, 0.3, 14), cream); band.position.set(sx, i * 3.2, -5.2); g.add(band); }
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.6, 14), dark); cap.position.set(sx, 18.2, -5.2); g.add(cap);
  }
  // pipes and overgrowth
  for (let i = 0; i < 4; i++) g.add(box(6.8, 0.12, 0.12, fx, 15.4, fz - 2.8 + i * 1.85, steel));
  for (let i = 0; i < 4; i++) g.add(box(0.12, 1.1, 0.12, fx - 3.2 + i * 2.1, 16.2, fz - 3.2, steel));
  g.add(box(6.8, 0.1, 0.12, fx, 16.75, fz - 3.2, steel));
  const down = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 8.0, 8), rust); down.rotation.z = Math.PI / 2.7; down.position.set(fx - 2.0, 9.0, fz + 2.2); g.add(down);
  for (const [x, z] of [[-11, 4.2], [-8, 3.2], [2.5, 5.8], [10, 4.8], [-1, -7]]) {
    for (let i = 0; i < 2; i++) { const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(1.0 + i * 0.2, 1), green); bush.position.set(x + i * 0.8, 0.8 + i * 0.4, z); g.add(bush); }
  }
  const tex = textBoard([{ text: '广钢遗址', size: 108, color: '#f0e4cb', weight: 700 }, { text: 'XILANG STEELWORKS · 1958', size: 28, color: '#cbbda4' }], 1024, 240, '#3b3a34');
  g.add(plane(5.8, 1.35, -4, 6.2, 1.85, tex));
  return g;
}
