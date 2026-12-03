import * as THREE from 'three';
import type { Assets } from '../../core/Assets';
import type { CollisionWorld } from '../../core/Collision';

const SIGN = '/assets/textures/signage/';

/**
 * Typical Guangzhou Metro street entrance: steel-framed glass canopy over a stair/escalator well,
 * a station-name fascia with the Line 1 roundel, and a free-standing "M" totem.
 * Built in local space with the opening facing -Z (yaw 0 = opening faces north).
 */
export async function buildEntrance(assets: Assets, stationKey: string, ref: string, collision?: CollisionWorld | null, at?: { x: number; z: number; yaw: number }) {
  const g = new THREE.Group();
  g.name = `entrance_${ref}`;
  const W = 5.2, L = 11, H = 3.4;
  // exit letter plate on the fascia corner
  const plate = letterPlate(ref);
  plate.position.set(W / 2 - 0.55, H - 0.45, -L / 2 - 0.2);
  plate.rotation.y = Math.PI;
  g.add(plate);
  // totem
  try {
    const tex = await assets.texture(`${SIGN}T_City_MetroTotem.png`, { wrap: false });
    const totem = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 3.1, 0.34), new THREE.MeshStandardMaterial({ color: 0x2c2f32, roughness: 0.6 }));
    body.position.y = 1.55;
    body.castShadow = true;
    const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.2 });
    for (const s of [-1, 1]) {
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 3.0), faceMat);
      face.position.set(0, 1.55, 0.172 * s);
      if (s < 0) face.rotation.y = Math.PI;
      totem.add(face);
    }
    totem.add(body);
    totem.position.set(W / 2 + 1.4, 0, -L / 2 + 0.8);
    g.add(totem);
  } catch {
    /* optional */
  }
  if (at) {
    g.position.set(at.x, 0, at.z);
    g.rotation.y = at.yaw;
    g.updateMatrixWorld(true);
    if (collision) {
      // block the upstand walls (back + sides); the open front lets the player walk to the stairs
      const pts = [
        [-W / 2 - 0.2, -L / 2 + 0.6],
        [-W / 2 - 0.2, L / 2 + 0.2],
        [W / 2 + 0.2, L / 2 + 0.2],
        [W / 2 + 0.2, -L / 2 + 0.6],
      ].map(([x, z]) => {
        const v = new THREE.Vector3(x, 0, z).applyMatrix4(g.matrixWorld);
        return [v.x, v.z] as [number, number];
      });
      collision.addPolygon(pts, false);
      // stop at the top of the stairs
      collision.addSegment(pts[0][0], pts[0][1], pts[3][0], pts[3][1]);
    }
  }
  return g;
}

function letterPlate(ref: string): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#f3d03e';
  x.fillRect(0, 0, 128, 128);
  x.fillStyle = '#1e1e1e';
  x.font = `700 ${ref.length > 1 ? 64 : 88}px Bahnschrift, Arial, sans-serif`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(ref, 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.3 }));
}
