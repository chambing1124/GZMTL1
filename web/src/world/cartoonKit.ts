import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/** 心动小镇-style 8-colour card: cream, peach, coral, butter, mint, sky, lavender, sage. */
export const CARTOON_COLORS = [
  0xfff0dc, 0xffb7a3, 0xff9aa2, 0xffd98f, 0x9fe0c2, 0x9fd4ee, 0xc9b6ec, 0xb8dda8,
] as const;
export const ROOF_COLORS = [0xd9826f, 0xc96f63, 0x7fb9b0, 0xb98b6f] as const;

const awningCanvas = document.createElement('canvas'); awningCanvas.width = 64; awningCanvas.height = 64;
{ const c = awningCanvas.getContext('2d')!; for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#fff0dc' : '#ff9aa2'; c.fillRect(i * 8, 0, 8, 64); } }
const awningTex = new THREE.CanvasTexture(awningCanvas); awningTex.colorSpace = THREE.SRGBColorSpace; awningTex.wrapS = awningTex.wrapT = THREE.RepeatWrapping; awningTex.repeat.set(2, 1);
const pavingCanvas = document.createElement('canvas'); pavingCanvas.width = 256; pavingCanvas.height = 256;
{ const c = pavingCanvas.getContext('2d')!; c.fillStyle = '#e7cfae'; c.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { c.fillStyle = (x + y) % 2 ? '#d9bfa2' : '#fff1dc'; c.beginPath(); c.roundRect(x * 32 + 2, y * 32 + 2, 28, 28, 6); c.fill(); c.strokeStyle = 'rgba(160,120,95,.18)'; c.stroke(); } }
const pavingTex = new THREE.CanvasTexture(pavingCanvas); pavingTex.colorSpace = THREE.SRGBColorSpace; pavingTex.wrapS = pavingTex.wrapT = THREE.RepeatWrapping; pavingTex.repeat.set(5, 5);
export const CARTOON_PAVING = pavingTex;
const stainCanvas = document.createElement('canvas'); stainCanvas.width = stainCanvas.height = 256;
{ const c = stainCanvas.getContext('2d')!; c.clearRect(0, 0, 256, 256); let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 18; i++) { const x = rnd() * 256, y = rnd() * 256, r = 12 + rnd() * 42; const g = c.createRadialGradient(x, y, 1, x, y, r); g.addColorStop(0, 'rgba(90,70,58,0.24)'); g.addColorStop(1, 'rgba(90,70,58,0)'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }
  for (let i = 0; i < 8; i++) { c.strokeStyle = 'rgba(80,65,55,0.18)'; c.lineWidth = 1 + rnd() * 1.5; c.beginPath(); let x = rnd() * 256, y = rnd() * 256; c.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (rnd() - 0.5) * 60; y += (rnd() - 0.5) * 60; c.lineTo(x, y); } c.stroke(); } }
export const CARTOON_STAIN = new THREE.CanvasTexture(stainCanvas); CARTOON_STAIN.colorSpace = THREE.SRGBColorSpace;
const shadowCanvas = document.createElement('canvas'); shadowCanvas.width = shadowCanvas.height = 128;
{ const c = shadowCanvas.getContext('2d')!; const g = c.createRadialGradient(64, 64, 8, 64, 64, 62); g.addColorStop(0, 'rgba(90,70,90,0.5)'); g.addColorStop(0.7, 'rgba(90,70,90,0.2)'); g.addColorStop(1, 'rgba(90,70,90,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }
const shadowTex = new THREE.CanvasTexture(shadowCanvas); shadowTex.colorSpace = THREE.SRGBColorSpace;
export function contactShadow(w: number, d: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.75, depthWrite: false, color: 0x8a7894 }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.018; m.renderOrder = 1; return m;
}
const matCache = new Map<string, THREE.MeshStandardMaterial>();
const mat = (color: number, rough = 0.82) => {
  const k = color + ':' + rough;
  let m = matCache.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 }); matCache.set(k, m); }
  return m;
};

/** Low-poly gable roof with eaves overhang and a soft ridge. */
export function gableRoof(w: number, d: number, rise: number, color: number): THREE.Mesh {
  const hw = w / 2 + 0.55, hd = d / 2 + 0.55;
  const verts = [
    -hw, 0, -hd, hw, 0, -hd, hw, 0, hd, -hw, 0, hd,
    0, rise, -hd, 0, rise, hd,
  ];
  const idx = [0, 1, 4, 1, 2, 5, 1, 5, 4, 2, 3, 5, 3, 0, 4, 3, 4, 5, 0, 3, 2, 0, 2, 1];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat(color, 0.78));
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

export interface ChibiOutfit { top: number; bottom: number; hair: number; skin: number; shoe: number; }

/** 3.5-head chibi with a large rounded head, soft hair cap, dot eyes and blush. */
export function makeChibi(o: ChibiOutfit): THREE.Group {
  const g = new THREE.Group();
  const legs: THREE.Object3D[] = [];
  const arms: THREE.Object3D[] = [];
  const skin = new THREE.MeshStandardMaterial({ color: o.skin, roughness: 0.72 });
  const top = new THREE.MeshStandardMaterial({ color: o.top, roughness: 0.85 });
  const bottom = new THREE.MeshStandardMaterial({ color: o.bottom, roughness: 0.85 });
  const hair = new THREE.MeshStandardMaterial({ color: o.hair, roughness: 0.7 });
  const shoe = new THREE.MeshStandardMaterial({ color: o.shoe, roughness: 0.7 });

  // legs + shoes: short, soft capsules
  for (const sx of [-0.11, 0.11]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.28, 4, 8), bottom);
    leg.position.set(sx, 0.34, 0); g.add(leg); legs.push(leg);
    const s = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.1, 4, 8), shoe);
    s.position.set(sx, 0.1, -0.03); s.rotation.x = Math.PI / 2; g.add(s);
  }
  // body / dress
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.34, 6, 12), top);
  body.position.y = 0.72; body.scale.z = 0.82; g.add(body);
  const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.34, 14, 1, true), bottom);
  skirt.position.y = 0.52; skirt.material.side = THREE.DoubleSide; g.add(skirt);
  // arms
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.3, 4, 8), top);
    arm.position.set(sx * 0.28, 0.78, 0); arm.rotation.z = sx * 0.22; g.add(arm); arms.push(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), skin);
    hand.position.set(sx * 0.34, 0.58, 0); g.add(hand);
  }
  // big head (head is ~1/3.5 of total height)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 20, 16), skin);
  head.position.y = 1.3; head.scale.set(1, 0.98, 0.9); g.add(head);
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.38), hair);
  hairCap.position.set(0, 1.34, 0.01); g.add(hairCap);
  // side bob
  for (const sx of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.2, 4, 8), hair);
    side.position.set(sx * 0.31, 1.15, -0.02); side.scale.z = 0.7; g.add(side);
  }
  // eyes and blush
  const eye = new THREE.MeshStandardMaterial({ color: 0x3a2c2a, roughness: 0.4 });
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), eye);
    e.position.set(sx * 0.135, 1.33, 0.37); e.scale.y = 1.35; g.add(e);
    const hi = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff })); hi.position.set(sx * 0.12, 1.35, 0.41); g.add(hi);
    const b = new THREE.Mesh(new THREE.CircleGeometry(0.055, 10), new THREE.MeshBasicMaterial({ color: 0xffb7b0, transparent: true, opacity: 0.6 }));
    b.position.set(sx * 0.24, 1.22, 0.35); g.add(b);
  }
  // soft smile
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.009, 6, 12, Math.PI), new THREE.MeshBasicMaterial({ color: 0x8a4a44 }));
  smile.position.set(0, 1.22, 0.385); smile.rotation.z = Math.PI; g.add(smile);
  g.traverse((x) => { if ((x as THREE.Mesh).isMesh) { x.castShadow = false; x.receiveShadow = true; } });
  g.name = 'chibi';
  g.userData.legs = legs; g.userData.arms = arms;
  return g;
}

export interface BlockOpts {
  width: number; depth: number; height: number; color: number; roof: number;
  windows: { frames: THREE.Matrix4[]; panes: THREE.Matrix4[]; boxes: THREE.Matrix4[]; colors: THREE.Color[] };
}

/** One cartoon block: rounded body, gable roof, door, awning and a simple sign board. */
export function makeBlock(o: BlockOpts): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(o.width, o.height, o.depth, 3, 0.18), mat(o.color));
  body.position.y = o.height / 2; body.castShadow = true; body.receiveShadow = true; g.add(body);
  const roof = gableRoof(o.width, o.depth, Math.min(2.2, o.height * 0.22), o.roof);
  roof.position.y = o.height; g.add(roof);
  // cream fascia + ridge so the roof reads as a finished cartoon roof
  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, o.depth + 1.3, 8), mat(0xfff0dc));
  ridge.rotation.x = Math.PI / 2; ridge.position.y = o.height + Math.min(2.2, o.height * 0.22); g.add(ridge);
  // cream base course
  g.add(contactShadow(o.width * 1.5, o.depth * 1.5));
  const base = new THREE.Mesh(new RoundedBoxGeometry(o.width + 0.1, 0.55, o.depth + 0.1, 2, 0.08), mat(0xbf9a90));
  base.position.y = 0.28; g.add(base);
  // door
  const plinthShadow = new THREE.Mesh(new RoundedBoxGeometry(o.width + 0.16, 0.34, o.depth + 0.16, 2, 0.04), new THREE.MeshBasicMaterial({ color: 0x5f4a50, transparent: true, opacity: 0.18, depthWrite: false }));
  plinthShadow.position.y = 0.28; g.add(plinthShadow);
  const door = new THREE.Mesh(new RoundedBoxGeometry(1.05, 1.9, 0.14, 2, 0.06), mat(0x8a5a48));
  door.position.set(0, 1.2, o.depth / 2 + 0.05); g.add(door);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), mat(0xffd98f, 0.35));
  knob.position.set(0.3, 1.2, o.depth / 2 + 0.13); g.add(knob);
  // eave shadow band gives the facade a top edge
  const eave = new THREE.Mesh(new RoundedBoxGeometry(o.width + 0.04, 0.22, o.depth + 0.04, 2, 0.04), new THREE.MeshStandardMaterial({ color: 0x6f5862, transparent: true, opacity: 0.35, roughness: 0.9 }));
  eave.position.y = o.height - 0.35; g.add(eave);
  // striped awning
  const aw = new THREE.Mesh(new RoundedBoxGeometry(Math.min(o.width - 0.8, 4.8), 0.18, 1.2, 2, 0.06), new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.8 }));
  aw.position.set(0, 2.35, o.depth / 2 + 0.55); aw.rotation.x = -0.18; g.add(aw);
  // sign board (no text, colour block only; readable from the street)
  const sign = new THREE.Mesh(new RoundedBoxGeometry(Math.min(o.width - 1.2, 3.6), 0.62, 0.16, 2, 0.06), mat(0xFFF0DC));
  sign.position.set(0, 2.85, o.depth / 2 + 0.14); g.add(sign);
  return g;
}
