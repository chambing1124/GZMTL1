import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { applyRenderBudget, limitPointLights, floorRegion } from '../core/renderBudget.ts';
import { HalfResolutionSSAOPass } from '../core/HalfResolutionSSAOPass.ts';
import { bakeStatic } from '../core/bake.ts';
import { setGroupVisible } from '../core/visibility.ts';

test('half-resolution SSAO stays half-sized through composer and DPR resizes', () => {
  const pass = new HalfResolutionSSAOPass(new THREE.Scene(), new THREE.PerspectiveCamera(), 640, 360, 16);
  pass.setSize(1280, 720);
  assert.equal(pass.width, 640);
  assert.equal(pass.height, 360);
  assert.equal(pass.kernel.length, 16);
  pass.setSize(901, 501);
  assert.equal(pass.width, 451);
  assert.equal(pass.normalRenderTarget.height, 251);
  assert.equal(pass.ssaoRenderTarget.width, 451);
  pass.dispose();
});

test('quality budgets resize shadow maps and clamp shared textures once, restoring authored limits', () => {
  const scene = new THREE.Scene(), sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.map = new THREE.WebGLRenderTarget(2048, 2048);
  let disposed = false;
  sun.shadow.map.addEventListener('dispose', () => { disposed = true; });
  const texture = new THREE.Texture(); texture.anisotropy = 8;
  const material = new THREE.MeshStandardMaterial({ map: texture, roughnessMap: texture });
  scene.add(sun, new THREE.Mesh(new THREE.BoxGeometry(), material));
  applyRenderBudget(scene, 1024, 2);
  assert.ok(disposed);
  assert.equal(sun.shadow.map, null);
  assert.equal(sun.shadow.mapSize.x, 1024);
  assert.equal(texture.anisotropy, 2);
  const version = texture.version;
  applyRenderBudget(scene, 1024, 2);
  assert.equal(texture.version, version, 'unchanged settings must not upload every texture again');
  applyRenderBudget(scene, 1536, 4);
  assert.equal(texture.anisotropy, 4);
  assert.equal(sun.shadow.mapSize.x, 1536);
});

test('final point-light cap includes late hall lights, intensity changes retain node count', () => {
  const scene = new THREE.Scene(), hall = new THREE.Group();
  scene.add(hall);
  for (let i = 0; i < 15; i++) (i < 8 ? scene : hall).add(new THREE.PointLight(0xffffff, i + 1, 10));
  assert.equal(limitPointLights(scene), 8);
  const lights: THREE.PointLight[] = [];
  scene.traverse(o => { if ((o as THREE.PointLight).isPointLight) lights.push(o as THREE.PointLight); });
  assert.equal(lights.length, 8);
  assert.ok(lights.every(l => l.intensity >= 8));
  for (const light of lights) light.intensity = 0;
  assert.equal(lights.filter(l => l.parent && l.visible).length, 8);
});

test('semantic floor baking preserves triangles and separates shared materials across floors', () => {
  const root = new THREE.Group(), material = new THREE.MeshStandardMaterial();
  for (const y of [-8, 0, -6]) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), material);
    mesh.position.y = y; root.add(mesh);
  }
  const { merged } = bakeStatic(root, () => false, 0, box => floorRegion(box, -6));
  assert.equal(merged.children.length, 3);
  const regions = new Set<string>(); let triangles = 0;
  merged.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    regions.add(floorRegion(o.geometry.boundingBox!, -6));
    triangles += o.geometry.index!.count / 3;
  });
  assert.deepEqual([...regions].sort(), ['platform', 'surface', 'transition']);
  assert.equal(triangles, 36);
});

test('hidden car containers retain lights and can show their meshes again', () => {
  const car = new THREE.Group(), light = new THREE.PointLight(0xffffff, 7);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  car.add(light, mesh); car.visible = false;
  setGroupVisible(car, false);
  assert.equal(car.visible, true);
  assert.equal(light.visible, true);
  assert.equal(light.intensity, 0);
  assert.equal(mesh.visible, false);
  setGroupVisible(car, true);
  assert.equal(mesh.visible, true);
  assert.equal(light.intensity, 7);
});

test('static batching retains facade weathering, cast shadows and receivers', () => {
  const root = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true });
  const facade = new THREE.Mesh(new THREE.PlaneGeometry(), material);
  facade.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(12).fill(0.5), 3));
  facade.castShadow = true;
  const base = new THREE.Mesh(new THREE.PlaneGeometry(), material);
  base.receiveShadow = true;
  root.add(facade, base);
  const { merged } = bakeStatic(root, () => false);
  const mesh = merged.children[0] as THREE.Mesh;
  assert.ok(mesh.castShadow && mesh.receiveShadow);
  assert.equal(mesh.geometry.attributes.color.getX(0), 0.5);
  assert.equal(mesh.geometry.attributes.color.getX(4), 1);
});
