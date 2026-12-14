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
      if (!mat || mat.userData.animated) return mat;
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
    m.envMapIntensity ?? '', m.bumpScale ?? '', m.normalScale?.toArray().join(',') ?? '',
    t(m.bumpMap), t(m.alphaMap),
    t(m.envMap), m.envMapRotation?.toArray().join(',') ?? '',
    t(m.lightMap), m.lightMapIntensity ?? '', m.aoMapIntensity ?? '',
    (mat as THREE.MeshPhysicalMaterial).transmission ?? '',
    (mat as THREE.MeshPhysicalMaterial).ior ?? '',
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
export function bakeStatic(root: THREE.Object3D, keep: (o: THREE.Object3D) => boolean, chunk = 0, regionFor?: (bounds: THREE.Box3) => string): { merged: THREE.Group; removed: number } {
  root.updateMatrixWorld(true);
  // 分组键：材质 + 空间块。全场合批会把整条街/整座城合成几个超大网格，
  // 包围盒大到视锥剔除永远命中，镜头只看得见一条街也要提交全部三角形。
  // chunk > 0 时按 chunk 米切块，块级包围盒可被正常剔除。
  const byKey = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[]; cast: boolean; receive: boolean }>();
  const victims: THREE.Object3D[] = [];
  const keepSet = new Set<THREE.Object3D>();
  root.traverse((o) => {
    if (keep(o)) {
      o.traverse((c) => keepSet.add(c));
    }
  });
  const m4 = new THREE.Matrix4();
  // Bake per-instance tint without enabling vertex colours on shared source materials.
  const tinted = new Map<THREE.Material, THREE.Material>();
  const tint = new THREE.Color();
  const uvChannelsByMaterial = new Map<THREE.Material, Set<string>>();
  root.traverseVisible((o) => {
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
        const source = mats[g.materialIndex ?? 0] ?? mats[0];
        let mat = source;
        if (inst?.instanceColor && !source.vertexColors) {
          mat = tinted.get(source) ?? source.clone();
          mat.vertexColors = true;
          tinted.set(source, mat);
        }
        const part = extractGroup(src, g.start, g.count);
        part.applyMatrix4(m4);
        // determinant < 0 flips winding: fix so back-face culling still works
        if (m4.determinant() < 0) flipWinding(part);
        let uvChannels = uvChannelsByMaterial.get(mat);
        if (!uvChannels) {
          uvChannels = new Set(['uv']);
          for (const value of Object.values(mat)) {
            if (value instanceof THREE.Texture && value.channel >= 1 && value.channel <= 3) {
              uvChannels.add('uv' + value.channel);
            }
          }
          uvChannelsByMaterial.set(mat, uvChannels);
        }
        if (inst?.instanceColor && !source.vertexColors) part.deleteAttribute('color');
        normalizeAttributes(part, mat.vertexColors, uvChannels);
        if (inst?.instanceColor) {
          inst.getColorAt(i, tint);
          const rgb = part.getAttribute('color');
          for (let v = 0; v < rgb.count; v++) {
            rgb.setXYZ(v, rgb.getX(v) * tint.r, rgb.getY(v) * tint.g, rgb.getZ(v) * tint.b);
          }
        }
        let cx = 0, cz = 0;
        if (chunk > 0) {
          part.computeBoundingBox();
          const bb = part.boundingBox!;
          cx = Math.floor(((bb.min.x + bb.max.x) / 2) / chunk);
          cz = Math.floor(((bb.min.z + bb.max.z) / 2) / chunk);
        }
        let region = '';
        if (regionFor) { part.computeBoundingBox(); region = regionFor(part.boundingBox!); }
        const key = (chunk > 0 ? mat.uuid + '|' + cx + '|' + cz : mat.uuid) + '|' + region;
        let bucket = byKey.get(key);
        if (!bucket) byKey.set(key, (bucket = { mat, geos: [], cast: false, receive: false }));
        bucket.cast ||= mesh.castShadow;
        bucket.receive ||= mesh.receiveShadow;
        bucket.geos.push(part);
      }
    }
    victims.push(mesh);
  });
  for (const v of victims) v.parent?.remove(v);
  const merged = new THREE.Group();
  merged.name = 'baked_static';
  for (const [, { mat, geos, cast, receive }] of byKey) {
    const g = mergeGeometries(geos, false);
    if (!g) continue;
    g.computeBoundingBox();
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = 'baked_' + (mat.name || 'mat');
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    mesh.matrixAutoUpdate = false;
    merged.add(mesh);
    for (const x of geos) x.dispose();
  }
  return { merged, removed: victims.length };
}

function extractGroup(src: THREE.BufferGeometry, start: number, count: number): THREE.BufferGeometry {
  const idx = src.index?.array;
  const g = new THREE.BufferGeometry();
  const remap = new Map<number, number>();
  const order: number[] = [];
  const newIdx = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const v = idx ? idx[start + i] : start + i;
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

/** Keep the UV channels actually sampled by this material and align layouts for merging. */
function normalizeAttributes(g: THREE.BufferGeometry, vertexColors: boolean, uvChannels: Set<string>) {
  const n = g.attributes.position.count;
  const keep = new Set(['position', 'normal', ...uvChannels]);
  if (vertexColors) keep.add('color');
  for (const name of Object.keys(g.attributes)) if (!keep.has(name)) g.deleteAttribute(name);
  if (vertexColors && !g.attributes.color) {
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  for (const channel of uvChannels) {
    if (!g.attributes[channel]) g.setAttribute(channel, new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  }
  if (!g.index) {
    const ix = new Uint32Array(n);
    for (let i = 0; i < n; i++) ix[i] = i;
    g.setIndex(new THREE.BufferAttribute(ix, 1));
  }
}
