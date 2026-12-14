import * as THREE from 'three';
import { textBoard } from './markers';

/** Original modular street kit. Every piece is built around a local facade at x=0, ground y=0. */
export interface KitPalette {
  wall: number; wall2: number; trim: number; frame: number; glass: number;
  lit: number; awning: number; signBg: string; signFg: string; sidewalk: number; curb: number;
}
export interface StationPack {
  key: string; name: string; style: string; floors: number; cols: number;
  store: string; storeSub: string; palette: KitPalette; ac: number; balcony: boolean;
}

const std = (color: number, roughness = 0.85, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

export function wallPanel(w: number, h: number, d: number, m: THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); return mesh;
}

export interface FacadeMaps {
  map?: THREE.Texture;
  rough?: THREE.Texture;
  normal?: THREE.Texture;
  glass?: THREE.Texture;
}

function windowGlass(color: number, normal?: THREE.Texture) {
  const pane = new THREE.MeshStandardMaterial({ color, roughness: 0.11, metalness: 0.36,
    normalMap: normal ?? null, normalScale: new THREE.Vector2(0.23, 0.23), envMapIntensity: 1.35 });
  pane.userData.cityClass = 'glass';
  return pane;
}

export function windowUnit(w: number, h: number, p: KitPalette, lit = false, normal?: THREE.Texture) {
  const g = new THREE.Group();
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.06, h, w), lit ? new THREE.MeshStandardMaterial({ color: 0x5c5a4e, emissive: p.lit, emissiveIntensity: 0.09, roughness: 0.35 }) : windowGlass(p.glass, normal));
  back.position.set(-0.36, h / 2, 0); g.add(back);
  const reveal = std(p.wall, 0.9);
  for (const y of [0, h]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, w + 0.2), reveal); r.position.set(-0.18, y, 0); g.add(r); }
  for (const s2 of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.36, h, 0.1), reveal); r.position.set(-0.18, h / 2, s2 * (w / 2 + 0.05)); g.add(r); }
  const frame = std(p.frame, 0.5, 0.4);
  for (const y of [0, h]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, w + 0.18), frame); bar.position.set(0, y, 0); g.add(bar); }
  for (const s of [-1, 1]) { const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.26, h, 0.1), frame); jamb.position.set(0, h / 2, s * (w / 2 + 0.05)); g.add(jamb); }
  for (const dz of [-w/6,w/6]) {
    const mullion=new THREE.Mesh(new THREE.BoxGeometry(.055,h,.045),frame);
    mullion.position.set(-.17,h/2,dz); g.add(mullion);
  }
  const transom=new THREE.Mesh(new THREE.BoxGeometry(.07,.05,w),frame);
  transom.position.set(-.16,h*.72,0); g.add(transom);
  const sill = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, w + 0.28), std(p.trim, 0.75)); sill.position.set(0.1, -0.08, 0); g.add(sill);
  return g;
}

export function storefront(width: number, p: KitPalette, text: string, sub: string, normal?: THREE.Texture) {
  const g = new THREE.Group();
  const frame = std(p.frame, 0.5, 0.4);
  const glass = windowGlass(0xc9dce4, normal);
  glass.transparent = true;
  glass.opacity = 0.36;
  glass.depthWrite = false;
  for (let i = 0; i < 3; i++) {
    const z = -width / 2 + 1.2 + i * (width - 2.4) / 2;
    const warm = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 2.0), new THREE.MeshBasicMaterial({ color: p.lit }));
    warm.position.set(-0.1, 1.55, z); warm.rotation.y = Math.PI / 2; g.add(warm);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.2, 2.0), glass); pane.position.set(0.05, 1.55, z); g.add(pane);
    for (const dz of [-1.0, 1.0]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.4, 0.1), frame); m.position.set(0.1, 1.4, z + dz); g.add(m); }
  }
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.3, 1.1), std(0x202427, 0.5, 0.2)); door.position.set(0.12, 1.15, width / 2 - 0.25); g.add(door);
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.55, width), std(0x22282a, 0.6)); fascia.position.set(0.1, 2.95, 0); g.add(fascia);
  return g;
}

export function awning(width: number, p: KitPalette) {
  const g = new THREE.Group();
  const a = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.1, width), std(p.awning, 0.8)); a.position.set(0.65, 2.75, 0); a.rotation.z = 0.07; g.add(a);
  for (const z of [-width / 2 + 0.5, width / 2 - 0.5]) { const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.1, 6), std(p.trim)); rod.position.set(0.0, 2.45, z); rod.rotation.z = Math.PI / 2; g.add(rod); }
  return g;
}

export function shopSign(width: number, p: KitPalette, text: string, sub: string) {
  const map = textBoard([{ text, size: 42, color: p.signFg, weight: 700 }, { text: sub, size: 16, color: p.signFg }], 768, 150, p.signBg);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.62), new THREE.MeshStandardMaterial({ map, roughness: 0.55 }));
  sign.rotation.y = Math.PI / 2; sign.position.set(0.3, 0, 0); return sign;
}

export function parapet(width: number, p: KitPalette) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.5, width + 0.4), std(p.trim, 0.8)));
  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.1, width + 0.5), std(p.wall2, 0.7)); cap.position.y = 0.3; g.add(cap);
  return g;
}

export function floorBand(width: number, p: KitPalette) {
  return new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, width), std(p.trim, 0.8));
}

export function downpipe(height: number, p: KitPalette) {
  const g = new THREE.Group();
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, height, 8), std(0x504b44, 0.55, 0.35)); pipe.position.y = height / 2; g.add(pipe);
  for (let i = 1; i < 5; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.08), std(p.trim)); b.position.set(-0.08, i * height / 5, 0); g.add(b); }
  return g;
}

export function acUnit(p: KitPalette) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.7), std(0xb8b4a7, 0.65, 0.2)); g.add(body);
  for (let i = 0; i < 4; i++) { const gr = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.33, 0.62), std(p.trim)); gr.position.x = 0.26; gr.position.y = -0.15 + i * 0.1; g.add(gr); }
  return g;
}

export function roofUnit(p: KitPalette, w = 1.5, d = 1.0) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(w, 0.55, d), std(0x8a8578, 0.7, 0.2)));
  for (let i = 0; i < 5; i++) { const l = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.02, 0.04), std(p.trim)); l.position.set(0, 0.29, -d / 2 + 0.12 + i * d / 5); g.add(l); }
  return g;
}

export function sidewalk(length: number, width: number, p: KitPalette) {
  const g = new THREE.Group();
  const walk = new THREE.Mesh(new THREE.BoxGeometry(length, 0.15, width), std(p.sidewalk, 0.9)); walk.position.y = 0.075; g.add(walk);
  const curb = new THREE.Mesh(new THREE.BoxGeometry(length, 0.18, 0.16), std(p.curb, 0.8)); curb.position.set(0, 0.09, -width / 2); g.add(curb);
  return g;
}

export function manhole(r = 0.38) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.02, 20), new THREE.MeshStandardMaterial({ color: 0x2f3232, roughness: 0.55, metalness: 0.5 }));
  m.position.y = 0.02; return m;
}

/** Assemble one original block from the kit; front face at local x=0, street on +x. */
export function buildStationBlock(pack: StationPack, maps: FacadeMaps = {}): THREE.Group {
  const g = new THREE.Group();
  const wall = new THREE.MeshStandardMaterial({
    color: new THREE.Color(pack.palette.wall).lerp(new THREE.Color(0xffffff), pack.key === 'DSK' ? 0.78 : 0.65),
    vertexColors: true, roughness: 0.94, map: maps.map ?? null, normalMap: maps.normal ?? null,
    normalScale: new THREE.Vector2(0.42, 0.42), roughnessMap: maps.rough ?? null,
  });
  wall.name = 'masonry';
  wall.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\nroughnessFactor = 0.75 + 0.20 * roughnessFactor;');
  };
  const wall2 = wall.clone();
  wall2.onBeforeCompile = wall.onBeforeCompile;
  wall2.color.setHex(pack.palette.wall2).lerp(new THREE.Color(0xffffff), 0.45);
  const h = pack.floors * 3.05 + 3.4;
  const depth = 9, z = 0;
  const body = new THREE.Mesh(new THREE.BoxGeometry(depth, h, 12, 1, Math.ceil(h / 0.9), 1), wall); body.position.set(-depth / 2 - 0.45, h / 2, z); g.add(body);
  // perforated facade skin: panels leave real openings around the window units
  for (let f = 0; f < pack.floors; f++) {
    const y = 3.7 + f * 3.05;
    for (const yy of [y - 1.42, y + 1.42]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.46, 12), wall); band.position.set(-0.09, yy, z); band.castShadow = true; band.receiveShadow = true; g.add(band);
    }
    for (let c = 0; c < pack.cols; c++) {
      const zz = -4.9 + c * (9.8 / Math.max(1, pack.cols - 1));
      for (const dz of [-1.32, 1.32]) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.9, 0.55), wall); pier.position.set(-0.09, y, zz + dz); pier.castShadow = true; pier.receiveShadow = true; g.add(pier);
      }
    }
  }
  // upper tonal panel sits behind the perforated skin, not in front of the windows
  const upper = new THREE.Mesh(new THREE.BoxGeometry(0.05, h - 5.4, 11.5), wall2); upper.position.set(-0.47, h - (h - 5.4) / 2, z); g.add(upper);
  for (let f = 0; f < pack.floors; f++) {
    const y = 3.7 + f * 3.05;
    const band = floorBand(11.9, pack.palette); band.position.set(0.04, y - 1.35, z); g.add(band);
    for (let c = 0; c < pack.cols; c++) {
      const zz = -4.9 + c * (9.8 / Math.max(1, pack.cols - 1));
      const win = windowUnit(1.75, 1.6, pack.palette, (f * pack.cols + c) % 5 === 0, maps.glass);
      win.position.set(0.02, y, zz); g.add(win);
      if (pack.key !== 'TYXL' && (c+f)%3 !== 1) {
        const lattice=std(pack.palette.frame,.52,.55);
        for(let j=-4;j<=4;j++) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(.025,1.46,.021),lattice);
          bar.position.set(.08,y+.79,zz+j*.18);g.add(bar);
        }
        const guard=new THREE.Mesh(new THREE.BoxGeometry(.038,.038,1.75),lattice);
        guard.position.set(.085,y+.67,zz);g.add(guard);
      }
      if (pack.balcony && f > 0 && c === (f % 2 ? 0 : pack.cols - 1)) {
        const rail = std(pack.palette.frame, 0.48, 0.6);
        const slab = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.16, 2.55), wall2);
        slab.position.set(0.5, y - 0.28, zz);
        g.add(slab);
        for (const dy of [0.18, 0.72]) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 2.5), rail);
          bar.position.set(1, y + dy, zz);
          g.add(bar);
        }
        for (const dz of [-1.2, -0.6, 0, 0.6, 1.2]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.96, 0.045), rail);
          post.position.set(1, y + 0.25, zz + dz);
          g.add(post);
        }
      }
      if ((f + c) % 3 === 0) { const ac = acUnit(pack.palette); ac.position.set(0.36, y - 0.65, zz + 0.25); g.add(ac); }
    }
  }
  // 两侧端头封板：立面皮到体块之间有 0.45m 空腔，不封侧面会从缝里漏出天空
  for (const sz of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(depth + 0.2, h, 0.08, 1, Math.ceil(h / 0.9), 1), wall);
    cap.position.set(-depth / 2 - 0.4, h / 2, sz * 6.02); cap.castShadow = true; g.add(cap);
  }
  if (pack.key === 'CJC') {
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.36, 12), wall2);
    lintel.position.set(1, 3.24, 0);
    g.add(lintel);
    for (const z of [-5.5, 0, 5.5]) {
      const column = new THREE.Mesh(new THREE.BoxGeometry(0.42, 3.1, 0.42, 1, 4, 1), wall);
      column.name = 'arcade-column';
      column.position.set(1.84, 1.55, z);
      g.add(column);
      for (const y of [0.17, 2.93]) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.34, 0.58), wall2);
        cap.position.set(1.84, y, z);
        g.add(cap);
      }
    }
  }
  const store = storefront(10.6, pack.palette, pack.store, pack.storeSub, maps.glass); store.position.set(0.02, 0, z); g.add(store);
  const awn = awning(10.4, pack.palette); awn.position.set(0.02, 0, z); g.add(awn);
  const sign = shopSign(5.4, pack.palette, pack.store, pack.storeSub); sign.position.set(0.3, 3.3, z); g.add(sign);
  const par = parapet(12, pack.palette); par.position.set(0.02, h + 0.25, z); g.add(par);
  for (const zz of [-5.9, 5.9]) { const dp = downpipe(h, pack.palette); dp.position.set(0.08, 0, zz); g.add(dp); }
  const ru = roofUnit(pack.palette, 1.8, 1.2); ru.position.set(-3.2, h + 0.55, -2.8); g.add(ru);
  const ru2 = roofUnit(pack.palette, 1.2, 1.0); ru2.position.set(-5.0, h + 0.55, 2.2); g.add(ru2);
  const walk = sidewalk(18, 2.0, pack.palette); walk.rotation.y = Math.PI / 2; walk.position.set(1.7, 0, z); g.add(walk);
  const mh = manhole(); mh.position.set(1.0, 0, 2.5); g.add(mh);
  g.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = !o.material.transparent;
    o.receiveShadow = true;
    if (o.material !== wall && o.material !== wall2) return;
    const { position, normal, uv } = o.geometry.attributes;
    const colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i) + o.position.x;
      const y = position.getY(i) + o.position.y;
      const z = position.getZ(i) + o.position.z;
      const damp = 1 - THREE.MathUtils.smoothstep(y, 0, 1.8);
      const shade = 1 - damp * (0.32 + 0.07 * Math.sin(2 * x + z)) - 0.24 * Math.max(0, -normal.getY(i));
      colors.set([shade, shade, shade * (1 - 0.06 * damp)], i * 3);
      // Project in metres, so narrow piers and full walls share the same brick scale.
      uv.setXY(i, (Math.abs(normal.getX(i)) > 0.5 ? z : x) / 9, (Math.abs(normal.getY(i)) > 0.5 ? z : y) / 9);
    }
    o.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  });
  return g;
}

export const STATION_PACKS: Record<string, StationPack> = {
  CJC: { key: 'CJC', name: '陈家祠', style: '岭南骑楼', floors: 4, cols: 3, store: '陈记凉茶', storeSub: 'CHEN TEA · 1890', ac: 2, balcony: false,
    palette: { wall: 0xb9a58a, wall2: 0x9e8a72, trim: 0x5c5146, frame: 0x3b3b38, glass: 0x172a32, lit: 0xffb76a, awning: 0x7d3f32, signBg: '#5a2d22', signFg: '#f1d9a7', sidewalk: 0x9d9587, curb: 0xc9c0ae } },
  XMK: { key: 'XMK', name: '西门口', style: '老城商住', floors: 5, cols: 4, store: '西关百货', storeSub: 'XIGUAN STORE', ac: 3, balcony: true,
    palette: { wall: 0xc0b39c, wall2: 0xa99a82, trim: 0x62594d, frame: 0x393b3a, glass: 0x182b33, lit: 0xffae5f, awning: 0x8a4b36, signBg: '#3a2b22', signFg: '#f2dfb8', sidewalk: 0xa39a8b, curb: 0xd1c7b3 } },
  LSLY: { key: 'LSLY', name: '烈士陵园', style: '八十年代住宅', floors: 6, cols: 4, store: '陵园五金', storeSub: 'HARDWARE', ac: 5, balcony: true,
    palette: { wall: 0xb2b0a4, wall2: 0x98978b, trim: 0x5c5b52, frame: 0x42433f, glass: 0x1b2b30, lit: 0xffc078, awning: 0x58665d, signBg: '#29352f', signFg: '#e7ddc3', sidewalk: 0x9b988d, curb: 0xc4c1b3 } },
  DSK: { key: 'DSK', name: '东山口', style: '民国红砖', floors: 3, cols: 3, store: '东山咖啡', storeSub: 'DONGSHAN COFFEE', ac: 1, balcony: true,
    palette: { wall: 0x9a5b48, wall2: 0x824b3d, trim: 0xd0c1a4, frame: 0x3d332b, glass: 0x1a2b30, lit: 0xffb266, awning: 0x3f5548, signBg: '#22352c', signFg: '#f1e2bd', sidewalk: 0xa89d8b, curb: 0xd2c8b3 } },
  TYXL: { key: 'TYXL', name: '体育西路', style: '现代商业', floors: 7, cols: 5, store: '天河运动', storeSub: 'TIANHE SPORT', ac: 2, balcony: false,
    palette: { wall: 0x9aa3a5, wall2: 0x7f898c, trim: 0x4b5558, frame: 0x2f3638, glass: 0x13252e, lit: 0xffd08a, awning: 0x394e59, signBg: '#1d2c33', signFg: '#dceaf0', sidewalk: 0x9da3a0, curb: 0xc7ccc5 } },
  XL: { key: 'XL', name: '西塱', style: '工业宿舍', floors: 4, cols: 4, store: '西塱士多', storeSub: 'XILANG STORE', ac: 3, balcony: true,
    palette: { wall: 0xa9a596, wall2: 0x8d8a7e, trim: 0x55534a, frame: 0x3b3e3b, glass: 0x1a2a2e, lit: 0xffc27a, awning: 0x5d6a5c, signBg: '#2c352e', signFg: '#e8dfc5', sidewalk: 0x9c998d, curb: 0xc5c1b1 } },
};
