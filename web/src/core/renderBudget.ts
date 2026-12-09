import * as THREE from 'three';

/** Apply at load/quality boundaries, never prune lights in the frame loop. */
export function limitPointLights(scene: THREE.Object3D, maximum = 8): number {
  const lights: THREE.PointLight[] = [];
  scene.traverse(o => { if ((o as THREE.PointLight).isPointLight) lights.push(o as THREE.PointLight); });
  lights.sort((a, b) => b.intensity * (b.distance || 10) - a.intensity * (a.distance || 10));
  for (const light of lights.slice(maximum)) light.removeFromParent();
  return Math.min(maximum, lights.length);
}

/** Clamp authored textures without replacing or resizing the source assets. */
export function applyRenderBudget(scene: THREE.Object3D, shadowSize: number, anisotropy: number) {
  const textures = new Set<THREE.Texture>();
  scene.traverse(o => {
    const light = o as THREE.DirectionalLight;
    if (light.isDirectionalLight && light.castShadow) {
      const shadow = light.shadow;
      if (shadow.mapSize.x !== shadowSize || shadow.mapSize.y !== shadowSize) {
        shadow.mapSize.set(shadowSize, shadowSize);
        shadow.map?.dispose(); shadow.map = null;
        shadow.mapPass?.dispose(); shadow.mapPass = null;
        shadow.needsUpdate = true;
      }
    }
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      for (const value of Object.values(material)) {
        if (!(value as THREE.Texture)?.isTexture) continue;
        const texture = value as THREE.Texture;
        if (textures.has(texture)) continue;
        textures.add(texture);
        // Remember the authored ceiling so a later quality upgrade can restore it.
        texture.userData.authoredAnisotropy ??= texture.anisotropy;
        const next = Math.max(1, Math.min(texture.userData.authoredAnisotropy, anisotropy));
        if (texture.anisotropy !== next) { texture.anisotropy = next; texture.needsUpdate = true; }
      }
    }
  });
}

/** A geometry crossing the floor boundary stays visible from both floors. */
export function floorRegion(bounds: THREE.Box3, splitY: number): string {
  return bounds.max.y <= splitY ? 'platform' : bounds.min.y >= splitY ? 'surface' : 'transition';
}
