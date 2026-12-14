import test from 'node:test';
import assert from 'node:assert/strict';
import { CollisionWorld } from '../core/Collision.ts';

const approx = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;

test('动态行人与车辆只阻挡所在楼层', () => {
  const world = new CollisionWorld();
  world.setDynamic([{ x: 0, z: 0, r: 0.34, y0: 0.18, y1: 1.98 }]);
  assert.equal(world.resolve({ x: 0.2, y: -8.6, z: 0 }, 0.3), false);
  assert.equal(world.resolve({ x: 0.2, y: 0.18, z: 0 }, 0.3), true);
  world.setDynamic([]);
  assert.equal(world.resolve({ x: 0.2, y: 0.18, z: 0 }, 0.3), false);
});

test('copyFrom 保留墙段和圆障碍的高度范围', () => {
  const source = new CollisionWorld();
  source.addSegment(-5, 0, 5, 0, -9, -4);
  source.addDisc(10, 0, 1, 0, 2);
  const target = new CollisionWorld();
  target.copyFrom(source);
  assert.equal(target.resolve({ x: 0, y: 0.18, z: 0.1 }, 0.3), false);
  assert.equal(target.resolve({ x: 0, y: -8.6, z: 0.1 }, 0.3), true);
  assert.equal(target.resolve({ x: 10.5, y: -8.6, z: 0 }, 0.3), false);
  assert.equal(target.resolve({ x: 10.5, y: 0.18, z: 0 }, 0.3), true);
});

test('crosses 同时考虑玩家半径和所处楼层', () => {
  const world = new CollisionWorld();
  world.addSegment(-5, 0, 5, 0, -9, -4);
  assert.equal(world.crosses(0, 1, 0, 0.2, 0, -8.6), false);
  assert.equal(world.crosses(0, 1, 0, 0.2, 0.3, -8.6), true);
  assert.equal(world.crosses(0, 1, 0, 0.2, 0.3, 0.18), false);
});

test('cutRect 只剪掉矩形内的部分，墙的两端保留', () => {
  const w = new CollisionWorld(6);
  w.addSegment(0, 0, 100, 0);            // 一条横穿矩形 (40..60) 的长墙
  w.cutRect(40, -5, 60, 5);
  const segs = [...w.segments()];
  assert.equal(segs.length, 2, '应被剪成两段');
  const xs = segs.map((s) => [Math.min(s.ax, s.bx), Math.max(s.ax, s.bx)]).sort((a, b) => a[0] - b[0]);
  assert.ok(approx(xs[0][0], 0) && approx(xs[0][1], 40), '左段 0..40');
  assert.ok(approx(xs[1][0], 60) && approx(xs[1][1], 100), '右段 60..100');
});

test('cutRect 完全在矩形内的墙整段消失', () => {
  const w = new CollisionWorld(6);
  w.addSegment(45, -2, 55, 2);
  w.cutRect(40, -5, 60, 5);
  assert.equal(w.size, 0);
});

test('cutRect 保留竖直范围', () => {
  const w = new CollisionWorld(6);
  w.addSegment(0, 0, 100, 0, -8, -4);
  w.cutRect(40, -5, 60, 5);
  for (const s of w.segments()) {
    assert.equal(s.y0, -8);
    assert.equal(s.y1, -4);
  }
});

test('竖直范围：站台墙不挡地面高度，站厅墙不挡站台高度', () => {
  const w = new CollisionWorld(6);
  w.addSegment(-5, 0, 5, 0, -9, -4);     // 只在站台层（-8.6）有效
  const onPlatform = { x: 0, y: -8.6, z: 0.05 };
  const onStreet = { x: 0, y: 0.18, z: 0.05 };
  assert.equal(w.resolve(onPlatform, 0.3), true, '站台高度应被挡');
  assert.equal(w.resolve(onStreet, 0.3), false, '地面高度应通过');
});

test('没有高度信息的墙按无限高处理（兼容旧数据）', () => {
  const w = new CollisionWorld(6);
  w.addSegment(-5, 0, 5, 0);
  assert.equal(w.resolve({ x: 0, y: -8.6, z: 0.05 }, 0.3), true);
  assert.equal(w.resolve({ x: 0, y: 30, z: 0.05 }, 0.3), true);
});

test('圆形障碍跨格登记：站在柱子边缘也能被检出', () => {
  const w = new CollisionWorld(6);
  w.addDisc(3, 3, 4);                    // 半径 4 > 格宽 6 的一格，覆盖 4 个格子
  // 玩家位于 x=-0.9（与圆心距离 3.9 < 4），该点落在中心格 (−1 号格) 里
  const hit = w.resolve({ x: -0.9, y: 0, z: 3.0 }, 0.3);
  assert.equal(hit, true, '圆心在邻格时也必须能查到');
});

test('street cuts retain gate handles, disabled wall fragments, discs and other floors', () => {
  const world = new CollisionWorld();
  const gate = world.addSegment(-1,0,1,0,-5,-2);
  gate.enabled = false;
  world.addSegment(-4,0,4,0,0,3).enabled = false;
  world.addDisc(5, 2, 0.4);
  world.setDynamic([{x:8,z:1,r:0.25}]);
  world.cutRect(-1,-1,1,1,s => s.y0 === 0);
  world.filterSegments(() => true);
  assert.equal(world.segments().length, 3);
  assert.ok(world.segments().includes(gate));
  assert.equal(world.resolve({x:3,y:0,z:0.1}, 0.3), false);
  assert.equal(world.resolve({x:0,y:-5,z:0.1}, 0.3), false);
  gate.enabled = true;
  assert.equal(world.resolve({x:0,y:-5,z:0.1}, 0.3), true);
  assert.equal(world.resolve({x:5,y:0,z:2.1}, 0.3), true);
  assert.equal(world.dynamicCount, 1);
});
