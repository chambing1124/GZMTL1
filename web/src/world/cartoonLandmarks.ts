import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { textBoard } from './markers';
import { contactShadow, gableRoof } from './cartoonKit';

const mat = (c: number, r = 0.82) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0 });
const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
  const o = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, 0.12), m);
  o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return o;
};
const plane = (w: number, h: number, x: number, y: number, z: number, tex: THREE.Texture) => {
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
  o.position.set(x, y, z); return o;
};

/** Chen Clan Academy: grey brick gate, green tile roof, ceramic ridge, stone lions, plaque. */
export function makeChenjiaci(): THREE.Group {
  const g = new THREE.Group(); g.name = 'Chenjiaci';
  const grey = mat(0x9a978d), dark = mat(0x2e2b27), cream = mat(0xe7d8c2), green = mat(0x4f7b70), red = mat(0xa74a3f);
  g.add(box(15, 0.35, 4.4, 0, 0.17, 0, grey));
  for (let i = 0; i < 3; i++) g.add(box(6.2 - i * 0.5, 0.18, 0.5, 0, 0.1 + i * 0.18, 2.4 + i * 0.35, cream));
  g.add(box(14.5, 5.8, 1.2, 0, 3.1, 0, grey));
  g.add(box(4.4, 4.2, 0.2, 0, 2.5, 0.65, dark));
  const arch = new THREE.Mesh(new THREE.CircleGeometry(2.2, 24, 0, Math.PI), dark);
  arch.position.set(0, 4.25, 0.66); arch.scale.y = 0.9; g.add(arch);
  // cream stone frame
  for (const sx of [-2.55, 2.55]) g.add(box(0.5, 4.4, 0.28, sx, 2.6, 0.75, cream));
  g.add(box(5.6, 0.55, 0.3, 0, 4.75, 0.75, cream));
  // muted vermilion door posts and a thin aged-gold plaque frame
  for (const sx of [-3.05, 3.05]) g.add(box(0.36, 4.3, 0.3, sx, 2.5, 0.8, red));
  g.add(box(5.9, 0.18, 0.24, 0, 6.30, 0.86, mat(0xc9a45f)));
  g.add(box(5.9, 0.18, 0.24, 0, 4.68, 0.86, mat(0xc9a45f)));
  // plaque
  const tex = textBoard([{ text: '陈氏书院', size: 120, color: '#2b2a26', weight: 700, font: "'KaiTi','STKaiti',serif" }, { text: 'CHEN CLAN ACADEMY', size: 30, color: '#5a554a' }], 1024, 300, '#e9e2d2');
  const pl = plane(5.2, 1.5, 0, 5.5, 0.72, tex); g.add(pl);
  // green tiled roof + ceramic ridge
  const roof = gableRoof(16.5, 3.6, 1.7, 0x4f7b70); roof.position.y = 6.2; g.add(roof);
  for (let i = -6; i <= 6; i++) g.add(box(0.22, 0.35 + (i % 2 ? 0.15 : 0), 0.22, i * 1.15, 6.95, 0, i % 3 ? mat(0xc9a45f) : mat(0x8a3f36)));
  // side relief panels
  for (const sx of [-7.5, 7.5]) for (let k = 0; k < 3; k++) {
    g.add(box(0.35, 1.6, 1.6, sx, 2.4 + k * 1.8, 1.1, cream));
    g.add(box(0.18, 1.1, 1.1, sx + (sx < 0 ? 0.15 : -0.15), 2.4 + k * 1.8, 1.1, grey));
  }
  // rear hall wall: covers the legacy white block behind the gate and gives the academy depth
  g.add(box(24, 12.0, 1.2, 0, 6.0, -5.2, grey));
  for (const sx of [-8, -4, 0, 4, 8]) {
    g.add(box(2.4, 3.4, 0.15, sx, 4.2, -4.55, dark));
    g.add(box(2.8, 3.8, 0.12, sx, 4.2, -4.5, cream));
  }
  const rearRoof = gableRoof(25, 2.8, 1.3, 0x4f7b70); rearRoof.position.set(0, 12.0, -5.2); g.add(rearRoof);
  g.add(contactShadow(30, 14));
  // lions
  for (const sx of [-5.3, 5.3]) {
    const base = box(1.0, 0.7, 1.2, sx, 0.35, 2.2, cream); g.add(base);
    g.add(box(0.55, 0.75, 0.8, sx, 1.1, 2.2, grey));
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 8), grey); head.position.set(sx, 1.7, 2.1); g.add(head);
    const mane = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.1, 6, 14), grey); mane.position.set(sx, 1.7, 2.1); g.add(mane);
  }
  // red lanterns
  for (const sx of [-3.3, 3.3]) g.add(box(0.28, 0.6, 0.28, sx, 4.9, 1.2, red));
  return g;
}

/** Dongshankou red-brick villa: cream porch, balcony, arched windows, terracotta roof. */
export function makeVilla(): THREE.Group {
  const g = new THREE.Group(); g.name = 'Dongshankou villa'; g.add(contactShadow(18, 16));
  const brick = mat(0xc9785f), cream = mat(0xfff0dc), dark = mat(0x4a5f6a), roofM = mat(0xd9826f);
  g.add(box(9.2, 7.6, 8.2, 0, 3.8, 0, brick));
  g.add(box(10.0, 0.4, 9.0, 0, 0.2, 0, cream));
  // cream porch and columns
  g.add(box(7.2, 0.35, 2.4, 0, 3.4, 4.7, cream));
  for (const sx of [-3.0, -1.0, 1.0, 3.0]) g.add(box(0.35, 3.4, 0.35, sx, 1.7, 4.9, cream));
  g.add(box(7.4, 0.45, 2.6, 0, 4.9, 4.6, cream));
  // door + windows
  g.add(box(1.8, 2.7, 0.2, 0, 1.6, 4.15, dark));
  for (const sx of [-2.8, 2.8]) for (const y of [2.0, 4.9]) {
    g.add(box(1.2, 1.7, 0.18, sx, y, 4.13, cream));
    g.add(box(0.9, 1.4, 0.06, sx, y, 4.24, dark));
  }
  // balcony rail
  for (let i = -3; i <= 3; i++) g.add(box(0.08, 0.7, 0.08, i * 0.85, 5.4, 5.7, cream));
  g.add(box(6.0, 0.12, 0.12, 0, 5.78, 5.7, cream));
  // terracotta hip roof
  const roof = gableRoof(10.2, 8.8, 2.2, 0xd9826f); roof.position.y = 7.6; g.add(roof);
  // garden wall
  g.add(box(16, 1.0, 0.4, 0, 0.5, 7.2, cream));
  return g;
}

/** Martyrs' Park white memorial hall: pediment, four columns, steps and bridge railing. */
export function makeMemorial(): THREE.Group {
  const g = new THREE.Group(); g.name = 'Memorial hall'; g.add(contactShadow(22, 16));
  const white = mat(0xece4d6), stone = mat(0xc2b7a4), stone2 = mat(0xb1a58f), dark = mat(0x3e3932), green = mat(0x5f8664);
  g.add(box(16, 0.4, 9, 0, 0.2, 0, stone));
  g.add(box(13.5, 5.6, 7.6, 0, 3.2, 0, white));
  // pediment
  const ped = new THREE.Mesh(new THREE.ConeGeometry(8.6, 2.6, 3), white); ped.rotation.y = Math.PI / 2; ped.position.set(0, 7.3, 4.0); ped.scale.z = 0.35; g.add(ped);
  // four columns
  for (const sx of [-4.2, -1.4, 1.4, 4.2]) g.add(box(0.55, 5.2, 0.55, sx, 3.4, 4.05, stone2));
  g.add(box(11.6, 0.5, 1.0, 0, 6.0, 3.9, stone2));
  g.add(box(12.2, 0.28, 0.7, 0, 6.35, 4.05, dark));
  const ptex = textBoard([{ text: '烈士纪念堂', size: 96, color: '#2f2b25', weight: 700, font: "'KaiTi','STKaiti',serif" }, { text: 'MARTYRS MEMORIAL HALL', size: 26, color: '#6a5e4e' }], 1024, 240, '#ded4c2');
  g.add(plane(5.2, 1.2, 0, 5.05, 4.08, ptex));
  // balcony and door
  g.add(box(11.0, 0.3, 1.8, 0, 3.5, 4.2, white));
  g.add(box(2.2, 3.0, 0.2, 0, 1.8, 4.02, dark));
  // steps and bridge
  for (let i = 0; i < 5; i++) g.add(box(5.2 + i * 0.4, 0.16, 0.5, 0, 0.1 + i * 0.16, 5.0 + i * 0.35, stone));
  for (const sx of [-3.4, 3.4]) {
    g.add(box(0.25, 1.0, 4.0, sx, 0.55, 7.2, stone));
    for (let i = 0; i < 5; i++) g.add(box(0.18, 0.9, 0.18, sx, 0.75, 5.6 + i * 0.8, white));
  }
  // trees flanking
  for (const sx of [-8.5, 8.5]) {
    g.add(box(0.7, 3.0, 0.7, sx, 1.5, 2.5, mat(0x8a6045)));
    for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.IcosahedronGeometry(1.8 - i * 0.2, 1), green); c.position.set(sx, 4.2 + i * 0.9, 2.5); g.add(c); }
  }
  return g;
}

/** Tianhe modern mall entrance: glass podium, wavy canopy and a slim teal tower. */
export function makeTianhe(): THREE.Group {
  const g = new THREE.Group(); g.name = 'Tianhe mall'; g.add(contactShadow(26, 16));
  const cream = mat(0xfff0dc), teal = new THREE.MeshStandardMaterial({ color: 0x8fd0dc, roughness: 0.25, metalness: 0.1 }), yellow = mat(0xffd166), dark = mat(0x4a5f6a);
  g.add(box(18, 6.2, 10, 0, 3.1, 0, cream));
  g.add(box(16, 4.4, 0.3, 0, 3.2, 5.1, teal));
  for (const sx of [-5.2, 0, 5.2]) g.add(box(3.6, 3.4, 0.2, sx, 2.8, 5.3, dark));
  // wavy canopy
  for (let i = -6; i <= 6; i++) {
    const c = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.18, 1.6, 2, 0.05), i % 2 ? cream : teal);
    c.position.set(i * 1.25, 4.9 + Math.cos(i * 0.7) * 0.25, 6.0); g.add(c);
  }
  // tower
  g.add(box(6.2, 20, 5.2, 5.5, 10, -3.0, teal));
  for (let i = 0; i < 5; i++) g.add(box(6.4, 0.2, 5.4, 5.5, 4 + i * 3.4, -3.0, cream));
  // sign
  const tex = textBoard([{ text: '天河城', size: 110, color: '#4a3a2c', weight: 700 }, { text: 'TEEMALL', size: 34, color: '#7a6650' }], 768, 220, '#fff0dc');
  g.add(plane(4.6, 1.3, 0, 4.0, 6.55, tex));
  // planters
  for (const sx of [-7, 7]) { g.add(box(2.2, 0.5, 1.2, sx, 0.25, 6.6, yellow)); }
  return g;
}


/** Guangxiao Temple, Ximenkou: red walls, three-bay gate, green roofs and a seven-tier pagoda. */
export function makeGuangxiao(): THREE.Group {
  const g = new THREE.Group(); g.name = 'Guangxiao Temple'; g.add(contactShadow(30, 18));
  const red = mat(0xa94b3c), cream = mat(0xe8dcc6), dark = mat(0x3a332b), green = mat(0x4d6f58), gold = mat(0xc7a45c);
  g.add(box(24, 0.5, 12, 0, 0.25, 0, cream));
  // three-bay gate
  g.add(box(19, 4.6, 1.1, 0, 2.3, 3.2, red));
  for (const sx of [-5.5, 0, 5.5]) {
    g.add(box(2.4, 3.4, 0.18, sx, 1.9, 3.78, dark));
    g.add(box(2.9, 3.9, 0.12, sx, 1.95, 3.72, cream));
  }
  g.add(box(19.6, 0.5, 1.4, 0, 4.75, 3.2, cream));
  const gateRoof = gableRoof(21, 3.8, 1.6, 0x4d6f58); gateRoof.position.y = 5.0; g.add(gateRoof);
  const plaque = textBoard([{ text: '光孝寺', size: 120, color: '#2d2822', weight: 700, font: "'KaiTi','STKaiti',serif" }, { text: 'GUANGXIAO TEMPLE', size: 28, color: '#6a5c49' }], 1024, 260, '#e6d7bd');
  g.add(plane(5.4, 1.4, 0, 4.35, 3.82, plaque));
  // main hall
  g.add(box(15, 5.8, 8, 0, 2.9, -2.6, red));
  for (const sx of [-4.8, -1.6, 1.6, 4.8]) g.add(box(0.5, 4.8, 0.5, sx, 2.6, 1.55, cream));
  const hallRoof = gableRoof(17.5, 9.4, 2.0, 0x4d6f58); hallRoof.position.set(0, 5.8, -2.6); g.add(hallRoof);
  // seven-tier pagoda at the east side
  const px = 8.2, pz = -4.2;
  g.add(box(4.6, 1.0, 4.6, px, 0.5, pz, cream));
  for (let i = 0; i < 7; i++) {
    const r = 1.8 - i * 0.18, y = 1.2 + i * 1.55;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.82, r, 1.15, 8), red); body.position.set(px, y, pz); g.add(body);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(r + 0.55, 0.55, 8), green); roof.position.set(px, y + 0.78, pz); g.add(roof);
  }
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.4, 8), gold); spire.position.set(px, 12.6, pz); g.add(spire);
  // incense burner and banyans
  g.add(box(1.4, 0.8, 1.4, 0, 0.45, 5.0, dark));
  g.add(box(1.0, 0.35, 1.0, 0, 0.95, 5.0, gold));
  for (const sx of [-10.5, 10.5]) {
    g.add(box(0.8, 3.6, 0.8, sx, 1.8, 1.0, mat(0x7a5c43)));
    for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.IcosahedronGeometry(2.2 - i * 0.25, 1), mat(0x4f6b3f)); c.position.set(sx, 4.2 + i * 0.8, 1.0); g.add(c); }
  }
  return g;
}

/** Tianhuan Plaza, Tiyu Xilu: twin glass domes, sunken garden and a green roof. */
export function makeTianhuan(): THREE.Group {
  const g = new THREE.Group(); g.name = 'Tianhuan Plaza'; g.add(contactShadow(34, 20));
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x7fb9c8, roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.72, envMapIntensity: 1.2 });
  const cream = mat(0xeee5d5), green = mat(0x5c7f55), dark = mat(0x394148), gold = mat(0xc9a45f);
  g.add(box(26, 0.35, 14, 0, 0.18, 0, cream));
  for (const sx of [-6.8, 6.8]) {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(6.4, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), glass);
    dome.scale.set(1.25, 0.82, 1); dome.position.set(sx, 0.4, 0); g.add(dome);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(7.8, 0.35, 8, 32), cream); rim.rotation.x = Math.PI / 2; rim.position.set(sx, 0.5, 0); g.add(rim);
    // green roof crown
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 3.4, 0.8, 20), green); crown.position.set(sx, 5.6, 0); g.add(crown);
    // entrance canopy
    g.add(box(4.4, 0.22, 2.6, sx, 3.1, 5.9, cream));
    for (const dz of [-1.1, 1.1]) g.add(box(0.18, 3.0, 0.18, sx + 2.0, 1.55, 5.9 + dz, gold));
  }
  // central sunken plaza and water
  g.add(box(5.6, 0.24, 7.2, 0, 0.12, 2.0, dark));
  const water = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 6.0), new THREE.MeshStandardMaterial({ color: 0x4f8d9c, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.8 }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, 0.26, 2.0); g.add(water);
  const tex = textBoard([{ text: '天环广场', size: 112, color: '#f1e5c9', weight: 700 }, { text: 'PARC CENTRAL', size: 34, color: '#cfc2a2' }], 1024, 240, '#2f4c43');
  g.add(plane(5.4, 1.3, 0, 3.7, 6.8, tex));
  for (const sx of [-11, 11]) { g.add(box(2.4, 0.5, 1.4, sx, 0.25, 6.2, gold)); }
  return g;
}

/** Xilang Steelworks: red-brick workshop, twin chimneys and a blast-furnace tower. */
export function makeXilangSteel(): THREE.Group {
  const g = new THREE.Group(); g.name = 'Xilang Steelworks'; g.add(contactShadow(30, 18));
  const brick = mat(0x9e5744), cream = mat(0xd8c9b2), rust = mat(0x7d4538), steel = mat(0x5b666a, 0.5), dark = mat(0x2f3537);
  g.add(box(24, 0.4, 14, 0, 0.2, 0, cream));
  // long workshop
  g.add(box(17, 7, 8, -2, 3.5, -1.8, brick));
  for (let i = 0; i < 5; i++) for (const y of [2.0, 4.8]) g.add(box(1.7, 1.2, 0.15, -8 + i * 3.0, y, 2.25, dark));
  const roof = gableRoof(19, 9.4, 1.8, 0x6b5b4c); roof.position.set(-2, 7, -1.8); g.add(roof);
  // twin chimneys with cream bands
  for (const sx of [5.2, 8.6]) {
    const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.3, 20, 16), brick); ch.position.set(sx, 10, -4.5); g.add(ch);
    for (let i = 1; i <= 5; i++) { const band = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.08, 0.35, 16), cream); band.position.set(sx, i * 3.4, -4.5); g.add(band); }
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.8, 16), dark); cap.position.set(sx, 20.2, -4.5); g.add(cap);
  }
  // blast furnace and pipes
  const furnace = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.8, 10, 12), steel); furnace.position.set(7.0, 5.2, 0.5); g.add(furnace);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 2.0, 2.2, 12), rust); top.position.set(7.0, 11.2, 0.5); g.add(top);
  for (const y of [4.2, 7.8]) { const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 9, 8), rust); pipe.rotation.z = Math.PI / 2; pipe.position.set(0.5, y, 0.5); g.add(pipe); }
  const tex = textBoard([{ text: '广钢遗址', size: 108, color: '#f0e4cb', weight: 700 }, { text: 'XILANG STEELWORKS · 1958', size: 28, color: '#cbbda4' }], 1024, 240, '#3b3a34');
  g.add(plane(5.8, 1.35, -2, 6.2, 2.7, tex));
  return g;
}
