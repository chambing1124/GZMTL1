import * as THREE from 'three';
import { makeChibi } from './cartoonKit';

/** Warm cream / muted sage station palette, so platform and concourse sit in the same world as the pastel city. */
export function applyStationPalette(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const next = list.map((raw) => {
      const m = raw as THREE.MeshStandardMaterial;
      if (!m || !m.isMeshStandardMaterial || m.userData.stationStyled) return raw;
      const n = (m.name + ' ' + mesh.name).toLowerCase();
      if (/glass|window/.test(n) && (m as THREE.MeshPhysicalMaterial).transparent) {
        m.color.setHex(0xa8d4df); m.roughness = 0.28; m.metalness = 0.08;
      } else if (/floor|terrazzo|tile|granite/.test(n)) {
        m.color.setHex(0xd8c6b2); m.roughness = 0.8;
      } else if (/wall|panel|concrete|plaster|column/.test(n)) {
        m.color.setHex(0xe9ddc9); m.roughness = 0.9;
      } else if (/metal|steel|rail|frame|truss/.test(n)) {
        m.color.setHex(0x8fa8a0); m.roughness = 0.5; m.metalness = 0.35;
      } else if (/dark|black|rubber|asphalt/.test(n)) {
        m.color.setHex(0x6f6258); m.roughness = 0.85;
      } else {
        return raw;
      }
      if (m.normalScale) m.normalScale.set(0.15, 0.15);
      m.envMapIntensity = Math.min(0.5, m.envMapIntensity);
      m.userData = { ...m.userData, stationStyled: true };
      m.needsUpdate = true;
      return m;
    });
    mesh.material = Array.isArray(mesh.material) ? next : next[0];
  });
}


/** Replace the realistic NPC figures in station interiors with 3.5-head chibi actors, keeping icons/interactions. */
export function restyleStationNpcs(root: THREE.Object3D): void {
  const outfits = [
    { top: 0xff9aa2, bottom: 0x9fd4ee, hair: 0x4a3028, skin: 0xffd9c2, shoe: 0xfff0dc },
    { top: 0x9fe0c2, bottom: 0xc9b6ec, hair: 0x2f2a2a, skin: 0xe8b08c, shoe: 0xffd98f },
    { top: 0xffd98f, bottom: 0x7fb9b0, hair: 0x7a4f3e, skin: 0xffd9c2, shoe: 0xffffff },
    { top: 0xc9b6ec, bottom: 0xffb7a3, hair: 0x4a3028, skin: 0xc98f6a, shoe: 0xfff0dc },
  ];
  let n = 0;
  root.traverse((o) => {
    if (!o.name.startsWith('NPC_') || o.userData.chibiActor) return;
    o.userData.chibiActor = true;
    const hidden: THREE.Object3D[] = [];
    o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) hidden.push(c); });
    hidden.forEach((c) => (c.visible = false));
    const c = makeChibi(outfits[n++ % outfits.length]);
    c.name = 'chibi_actor';
    o.add(c);
  });
}
