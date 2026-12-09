import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerformanceMonitor, ResolutionGovernor, type FrameMetrics } from '../core/PerformanceMonitor.ts';

const frame = (overrides: Partial<FrameMetrics> = {}): FrameMetrics => ({
  fps: 60, p50: 16.7, p95: 16.7, p99: 16.7,
  updateMs: 2, renderMs: 4, cpuMs: 6, longFrames: 0, seconds: 1, ...overrides,
});

test('60Hz reports 60 FPS and separates update/render CPU time', () => {
  const monitor = new PerformanceMonitor();
  let result: FrameMetrics | null = null;
  for (let i = 0; i < 60; i++) result = monitor.record(1 / 60, 2, 4);
  assert.ok(result);
  assert.ok(Math.abs(result.fps - 60) < 1e-6);
  assert.ok(Math.abs(result.p95 - 1000 / 60) < 1e-6);
  assert.equal(result.cpuMs, 6);
  assert.equal(result.updateMs, 2);
  assert.equal(result.renderMs, 4);
});

test('raw 300ms stall is not hidden by the 100ms simulation clamp', () => {
  const monitor = new PerformanceMonitor();
  for (let i = 0; i < 42; i++) monitor.record(1 / 60, 1, 2);
  const result = monitor.record(0.3, 200, 20)!;
  assert.equal(result.p99, 300);
  assert.equal(result.longFrames, 1);
  assert.ok(Math.abs(result.fps - 43) < 1e-6);
});

test('zero/invalid intervals and resets do not pollute a sampling window', () => {
  const monitor = new PerformanceMonitor();
  for (const dt of [0, -1, NaN, Infinity]) assert.equal(monitor.record(dt, 1, 1), null);
  monitor.record(0.9, 1, 1);
  monitor.reset();
  assert.equal(monitor.record(0.2, 1, 1), null);
  assert.equal(monitor.record(0.8, 1, 1)!.fps, 2);
});

test('resolution drops in small steps after one slow window and recovers on stable 60Hz', () => {
  const governor = new ResolutionGovernor();
  const slow = frame({ fps: 28, p95: 40 });
  assert.equal(governor.next(slow, 1), 0.95);
  for (let i = 0; i < 5; i++) assert.equal(governor.next(frame(), 0.95), 0.95);
  assert.equal(governor.next(frame(), 0.95), 1);
});

test('good average FPS with poor p95 cannot raise resolution; scale stays bounded', () => {
  const governor = new ResolutionGovernor();
  assert.equal(governor.next(frame({ p95: 25 }), 0.8), 0.75);
  for (let i = 0; i < 10; i++) assert.equal(governor.next(frame({ fps: 20, p95: 50 }), 0.6), 0.6);
  governor.reset();
  for (let i = 0; i < 10; i++) assert.equal(governor.next(frame(), 1), 1);
});

test('60Hz quantization does not force constant downscaling; busy over-budget frames do', () => {
  const governor = new ResolutionGovernor();
  assert.equal(governor.next(frame({ p95: 16.67 }), 1), 1);
  assert.equal(governor.next(frame({ p95: 16.8, cpuMs: 14 }), 1), 0.95);
  assert.equal(governor.next(frame({ p95: 18, cpuMs: 3 }), 0.95), 0.9);
});

test('one multi-second loading stall is only one slow-window observation', () => {
  const governor = new ResolutionGovernor();
  assert.equal(governor.next(frame({ fps: 0.25, p95: 4000, seconds: 4 }), 1), 1);
  assert.equal(governor.next(frame(), 1), 1);
});
