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
