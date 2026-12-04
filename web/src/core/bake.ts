import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 把参数完全相同的材质合并成同一个实例，返回被复用的数量。
 * bakeStatic 是按材质合并几何的，材质不去重时合批几乎没有收益
 * （主场景里"每个小方块 new 一个材质"会让同一块砖变成上百个材质）。
 */
export function dedupeMaterials(root: THREE.Object3D): number {
  const canon = new Map<string, THREE.Material>();
  let reused = 0;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const out = list.map((mat) => {
      if (!mat) return mat;
      const key = materialKey(mat);
      const hit = canon.get(key);
      if (hit && hit !== mat) { reused++; return hit; }
      if (!hit) canon.set(key, mat);
      return mat;
    });
    mesh.material = Array.isArray(mesh.material) ? out : out[0];
  });
  return reused;
}

function materialKey(mat: THREE.Material): string {
  const m = mat as THREE.MeshStandardMaterial;
  const t = (x: THREE.Texture | null | undefined) => (x ? x.uuid : '');
  return [
    mat.type,
    mat.name,
    m.color ? m.color.getHexString() : '',
    m.emissive ? m.emissive.getHexString() : '',
    m.emissiveIntensity ?? '',
    m.roughness ?? '',
    m.metalness ?? '',
    m.opacity,
    m.transparent ? 1 : 0,
    mat.side,
    m.flatShading ? 1 : 0,
    m.vertexColors ? 1 : 0,
    mat.alphaTest,
    mat.depthWrite ? 1 : 0,
    t(m.map), t(m.normalMap), t(m.roughnessMap), t(m.metalnessMap), t(m.emissiveMap), t(m.aoMap),
  ].join('|');
}

/**
 * Collapse every static mesh under `root` (including EXT_mesh_gpu_instancing InstancedMeshes) into one
 * merged mesh per material, with world transforms baked in. Blender kits arrive as hundreds of nodes;
 * after baking a station is ~1 draw call per material, which keeps integrated GPUs well above 30 fps.
 * Meshes for which `keep(obj)` returns true (animated doors, anchors, colliders) are left untouched.
 */
export function bakeStatic(root: THREE.Object3D, keep: (o: THREE.Object3D) => boolean): { merged: THREE.Group; removed: number } {
  root.updateMatrixWorld(true);
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const victims: THREE.Object3D[] = [];
  const keepSet = new Set<THREE.Object3D>();
  root.traverse((o) => {
    if (keep(o)) {
      o.traverse((c) => keepSet.add(c));
    }
  });
  const m4 = new THREE.Matrix4();
  root.traverse((o) => {
    if (keepSet.has(o)) return;
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.Material[];
    const src = mesh.geometry as THREE.BufferGeometry;
    const inst = (mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh) : null;
    const count = inst ? inst.count : 1;
    for (let i = 0; i < count; i++) {
      if (inst) {
        inst.getMatrixAt(i, m4);
        m4.premultiply(mesh.matrixWorld);
      } else m4.copy(mesh.matrixWorld);
      const groups = src.groups.length ? src.groups : [{ start: 0, count: src.index ? src.index.count : src.attributes.position.count, materialIndex: 0 }];
      for (const g of groups) {
        const mat = mats[g.materialIndex ?? 0] ?? mats[0];
        let part = src.index ? extractGroup(src, g.start, g.count) : src.clone();
        part.applyMatrix4(m4);
        // determinant < 0 flips winding: fix so back-face culling still works
        if (m4.determinant() < 0) flipWinding(part);
        part = normalizeAttributes(part);
        (byMat.get(mat) ?? byMat.set(mat, []).get(mat)!).push(part);
      }
    }
    victims.push(mesh);
  });
  for (const v of victims) v.parent?.remove(v);
  const merged = new THREE.Group();
  merged.name = 'baked_static';
  for (const [mat, geos] of byMat) {
    const g = mergeGeometries(geos, false);
    if (!g) continue;
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = 'baked_' + (mat.name || 'mat');
    mesh.matrixAutoUpdate = false;
    merged.add(mesh);
    for (const x of geos) x.dispose();
  }
  return { merged, removed: victims.length };
}

function extractGroup(src: THREE.BufferGeometry, start: number, count: number): THREE.BufferGeometry {
  const idx = src.index!.array;
  const g = new THREE.BufferGeometry();
  const remap = new Map<number, number>();
  const order: number[] = [];
  const newIdx = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const v = idx[start + i];
    let n = remap.get(v);
    if (n === undefined) {
      n = order.length;
      remap.set(v, n);
      order.push(v);
    }
    newIdx[i] = n;
  }
  for (const [name, attr] of Object.entries(src.attributes)) {
    const a = attr as THREE.BufferAttribute;
    const size = a.itemSize;
    const out = new Float32Array(order.length * size);
    for (let i = 0; i < order.length; i++) for (let k = 0; k < size; k++) out[i * size + k] = a.getComponent(order[i], k);
    g.setAttribute(name, new THREE.BufferAttribute(out, size, false));
  }
  g.setIndex(new THREE.BufferAttribute(newIdx, 1));
  return g;
}

function flipWinding(g: THREE.BufferGeometry) {
  if (!g.index) return;
  const a = g.index.array as Uint32Array;
  for (let i = 0; i < a.length; i += 3) {
    const t = a[i + 1];
    a[i + 1] = a[i + 2];
    a[i + 2] = t;
  }
}

/** mergeGeometries needs identical attribute sets: keep position/normal/uv/uv1, add missing ones. */
function normalizeAttributes(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.attributes.position.count;
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'uv1'].includes(name)) g.deleteAttribute(name);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (g.attributes.uv1) g.deleteAttribute('uv1');
  if (!g.index) {
    const ix = new Uint32Array(n);
    for (let i = 0; i < n; i++) ix[i] = i;
    g.setIndex(new THREE.BufferAttribute(ix, 1));
  }
  return g;
}
