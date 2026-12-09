import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CrowdAnimationSystem, syncWalkMotion } from '../systems/CrowdAnimationSystem.ts';

function actor(x = 0, y = 0, z = 0) {
  return {
    position: { x, y, z }, rotation: { y: 0 }, mesh: { castShadow: true },
    outfit: { headless: false }, visible: true, stride: 0, speed: 1,
    updates: [] as number[], poses: 0,
    update(dt: number) { this.updates.push(dt); },
    ensurePosed() { this.poses++; },
  };
}
const viewer = { x: 0, y: 0, z: 0 };

test('near/mid/far animation cadence is 60/30/10 Hz with conserved elapsed time', () => {
  for (const [distance, expected] of [[5, 60], [20, 30], [45, 10]]) {
    const c = actor(distance);
    const system = new CrowdAnimationSystem();
    for (let i = 0; i < 60; i++) system.update(c as any, 1 / 60, viewer);
    assert.equal(c.updates.length, expected);
    assert.ok(Math.abs(c.updates.reduce((a, b) => a + b, 0) - 1) < 1e-6);
    assert.equal(c.mesh.castShadow, distance < 30);
  }
});

test('distance uses all axes; far characters resume without a large catch-up step', () => {
  const c = actor(0, 0, 80);
  const system = new CrowdAnimationSystem();
  for (let i = 0; i < 600; i++) system.update(c as any, 1 / 60, viewer);
  assert.equal(c.updates.length, 0);
  c.position.z = 5;
  system.update(c as any, 1 / 60, viewer);
  assert.deepEqual(c.updates, [1 / 60]);
  c.visible = false;
  system.update(c as any, 1, viewer);
  assert.equal(c.updates.length, 1);
});

test('walking phase follows displacement; stopping does not advance stride', () => {
  const c = actor(3, 0, 4);
  syncWalkMotion(c as any, 0, 0, 2);
  assert.equal(c.stride, 5);
  assert.equal(c.speed, 2.5);
  syncWalkMotion(c as any, 3, 4, 1 / 60);
  assert.equal(c.stride, 5);
  assert.equal(c.speed, 0);
});
