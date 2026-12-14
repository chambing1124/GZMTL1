import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { dedupeMaterials, bakeStatic } from '../core/bake.ts';

test('dedupeMaterials 合并参数相同的材质，保留不同材质', () => {
  const root = new THREE.Group();
  const a = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xff0000 }));
  const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xff0000 }));
  const c = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x00ff00 }));
  root.add(a, b, c);
  const reused = dedupeMaterials(root);
  assert.equal(reused, 1);
  assert.equal(a.material, b.material);
  assert.notEqual(a.material, c.material);
});

test('bakeStatic 按材质合并静态网格并移除原节点', () => {
  const root = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x2266ff });
  for (let i = 0; i < 5; i++) root.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat));
  const { merged, removed } = bakeStatic(root, () => false);
  assert.equal(removed, 5);
  assert.equal(merged.children.length, 1);
});

test('bakeStatic preserves the secondary UVs sampled by baked AO', () => {
  const root = new THREE.Group();
  const aoMap = new THREE.Texture();
  aoMap.channel = 1;
  const material = new THREE.MeshStandardMaterial({ aoMap });
  const geometry = new THREE.PlaneGeometry();
  const uv = geometry.getAttribute('uv');
  geometry.setAttribute('uv1', uv.clone());
  root.add(new THREE.Mesh(geometry, material), new THREE.Mesh(geometry, material));
  const mesh = bakeStatic(root, () => false).merged.children[0] as THREE.Mesh;
  const baked = mesh.geometry.getAttribute('uv1');
  assert.equal(baked.count, uv.count * 2);
  const order = [...new Set(geometry.index!.array)];
  assert.deepEqual(Array.from(baked.array.slice(0, 8)), order.flatMap(i => [uv.getX(i), uv.getY(i)]));
});

test('bakeStatic does not duplicate non-indexed geometry per material group', () => {
  const root = new THREE.Group();
  const material = new THREE.MeshStandardMaterial();
  const source = new THREE.BoxGeometry().toNonIndexed();
  root.add(new THREE.Mesh(source, material));
  const mesh = bakeStatic(root, () => false).merged.children[0] as THREE.Mesh;
  assert.equal(mesh.geometry.index?.count, source.getAttribute('position').count);
});

test('an invisible city or landmark parent cannot leak into a visible static batch', () => {
  const root = new THREE.Group(), hidden = new THREE.Group();
  hidden.visible = false;
  root.add(hidden);
  hidden.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
  const result = bakeStatic(root, () => false);
  assert.equal(result.removed, 0);
  assert.equal(hidden.children.length, 1);
});

test('bakeStatic preserves per-instance glazing tint without changing the shared material', () => {
  const root = new THREE.Group();
  const material = new THREE.MeshStandardMaterial();
  const panes = new THREE.InstancedMesh(new THREE.PlaneGeometry(), material, 2);
  panes.setColorAt(0, new THREE.Color(1, 0, 0));
  panes.setColorAt(1, new THREE.Color(0, 1, 0));
  root.add(panes);
  const { merged } = bakeStatic(root, () => false);
  assert.equal(merged.children.length, 1);
  const mesh = merged.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  assert.equal(material.vertexColors, false);
  assert.equal(mesh.material.vertexColors, true);
  const rgb = mesh.geometry.getAttribute('color');
  assert.deepEqual([rgb.getX(0), rgb.getY(0), rgb.getX(4), rgb.getY(4)], [1, 0, 0, 1]);
});
