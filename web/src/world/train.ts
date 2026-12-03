import type { LineInfo, LineStation } from '../api/types';

/**
 * Train motion shared by the ride and the platform scene, so a handoff between them keeps the
 * speed continuous: cruise VMAX, accelerate at ACCEL, brake at BRAKE. Braking from VMAX takes
 * VMAX^2 / (2 BRAKE) = 150 m, which is also where the ride hands the arriving train to the platform
 * scene and where the platform scene hands a departing train back to the ride.
 */
export const VMAX = 19; // m/s visual cruise
export const ACCEL = 1.3; // m/s^2
export const BRAKE = 1.2; // m/s^2
export const HANDOFF_DIST = 150; // m from the stop

/** Seconds a train braking at `brake` from speed v needs to stop. */
export const stopTime = (v: number, brake = BRAKE) => v / brake;

const sorted = (line: LineInfo) => [...line.stations].sort((a, b) => a.order - b.order);

/** Terminus in the direction of travel (+1 = towards 广州东站, -1 = towards 西塱). */
export function terminusOf(line: LineInfo, dir: 1 | -1): LineStation {
  const st = sorted(line);
  return dir > 0 ? st[st.length - 1] : st[0];
}

/** Next explorable station after `fromKey` in direction `dir`, or null if none before the terminus. */
export function nextExplorable(line: LineInfo, fromKey: string, dir: 1 | -1): LineStation | null {
  const st = sorted(line);
  const i = st.findIndex((s) => s.key === fromKey);
  if (i < 0) return null;
  for (let k = i + dir; k >= 0 && k < st.length; k += dir) if (st[k].explorable) return st[k];
  return null;
}

/** Where a train leaving `fromKey` in `dir` will stop next: the next explorable station, else the terminus (null at the terminus itself). */
export function nextStop(line: LineInfo, fromKey: string, dir: 1 | -1): LineStation | null {
  const n = nextExplorable(line, fromKey, dir);
  if (n) return n;
  const term = terminusOf(line, dir);
  return term.key === fromKey ? null : term;
}

/** mm:ss for countdowns */
export function clock(sec: number) {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
