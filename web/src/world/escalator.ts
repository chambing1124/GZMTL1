/**
 * The stair / escalator group between platform and concourse, as built by scripts/10_build_platform.py
 * (build_stair_group), in the platform kit's frame: x along the platform, z across, y up from the
 * platform floor. The concourse scene uses the same x / z and puts its floor at y = RISE, so a rider
 * keeps the same x, z and height when the view hands over between the two scenes.
 *
 *   up escalator   z  0.95 ..  1.95, carries +x (platform -> concourse)
 *   down escalator z -1.95 .. -0.95, carries -x (concourse -> platform)
 *   fixed stair    z -0.62 ..  0.62 (150 / 300 steps with a mid landing)
 * Bottom landings start at x = -7.0, the 30 degree incline runs x -4.8 .. 4.21, top landing to 7.4.
 */
export const RISE = 5.2;
const TAN30 = Math.tan(Math.PI / 6);
export const ESC = { x0: -7.0, xb0: -4.8, xb1: -4.8 + RISE / TAN30, x1: 7.4 };
/**
 * A rider hands over to the other scene here (inside the ceiling void, out of both floors' view). Up is
 * past down, so someone just handed over is not inside the other scene's trigger (no back-and-forth).
 */
export const HANDOVER_UP_X = 5.45; // platform -> concourse, going up
export const HANDOVER_DOWN_X = 0.6; // concourse -> platform, going down
/** the kit's fixed stair ends here at the concourse level (scripts/10_build_platform.py) */
export const STAIR_TOP_X = 7.3;
/** escalator speed (m/s): a little faster than the real 0.65 so the ride is not tedious */
export const ESC_SPEED = 0.85;

export interface Band {
  name: 'up' | 'down' | 'stair';
  z0: number;
  z1: number;
  x0: number;
  x1: number;
  /** conveyor direction along x (0 = fixed stair) */
  dir: 1 | -1 | 0;
  /** walking surface height above the platform floor at x */
  y: (x: number) => number;
}

const TOP = RISE + 0.05;   // 与站厅地板（RISE + 0.05）齐平，避免厅口 5cm 台阶
const escY = (x: number) => Math.max(0, Math.min(TOP, (x - ESC.xb0) * TAN30));
function stairY(x: number) {
  // 18 risers of 0.15 from x -6.0, a 1.5 m landing, then 17 risers to the concourse
  if (x <= -6.0) return 0;
  if (x <= -0.6) return Math.min(2.7, Math.ceil((x + 6.0) / 0.3) * 0.15);
  if (x <= 0.9) return 2.7;
  return Math.min(TOP, 2.7 + Math.ceil((x - 0.9) / 0.3) * 0.15);
}

export const BANDS: Band[] = [
  { name: 'up', z0: 0.95, z1: 1.95, x0: ESC.x0, x1: ESC.x1, dir: 1, y: escY },
  { name: 'down', z0: -1.95, z1: -0.95, x0: ESC.x0, x1: ESC.x1, dir: -1, y: escY },
  { name: 'stair', z0: -0.62, z1: 0.62, x0: -6.0, x1: ESC.x1, dir: 0, y: stairY },
];

/** the band a point is standing in (within its x span and between its balustrades) */
export function bandAt(x: number, z: number): Band | null {
  for (const b of BANDS) if (z > b.z0 - 0.02 && z < b.z1 + 0.02 && x > b.x0 - 0.05 && x < b.x1 + 0.05) return b;
  return null;
}

/**
 * Collision for the group: balustrades along every band, closed between the band entries at both ends.
 * xMin clips everything west of it (the concourse floor is solid there: only the opening needs walls);
 * outer adds the cladding on both long sides (the platform, where the group stands on the floor).
 */
export function bandWalls(
  add0: (ax: number, az: number, bx: number, bz: number) => void,
  opts: { bottomOpen: boolean; topOpen: boolean; xMin?: number; outer?: boolean },
) {
  const xMin = opts.xMin ?? -Infinity;
  const add = (ax: number, az: number, bx: number, bz: number) => {
    if (Math.max(ax, bx) < xMin) return;
    if (ax < xMin) (az = az + ((bz - az) * (xMin - ax)) / (bx - ax)), (ax = xMin);
    if (bx < xMin) (bz = bz + ((az - bz) * (xMin - bx)) / (ax - bx)), (bx = xMin);
    add0(ax, az, bx, bz);
  };
  for (const b of BANDS) {
    add(b.x0, b.z0, b.x1, b.z0);
    add(b.x0, b.z1, b.x1, b.z1);
  }
  if (opts.outer) {
    add(ESC.x0, -2.3, ESC.x1, -2.3);
    add(ESC.x0, 2.3, ESC.x1, 2.3);
  }
  // ends: solid between / outside the bands, open at each band when that end is walkable in this scene
  const edges: Array<[number, number]> = [
    [-2.3, -1.95],
    [-0.95, -0.62],
    [0.62, 0.95],
    [1.95, 2.3],
  ];
  for (const x of [ESC.x0, ESC.x1]) {
    for (const [a, c] of edges) add(x, a, x, c);
    const open = x === ESC.x0 ? opts.bottomOpen : opts.topOpen;
    if (!open) for (const b of BANDS) add(x, b.z0, x, b.z1);
  }
  // the fixed stair starts a little later: close its gap at the bottom landing
  add(ESC.x0, -0.62, -6.0, -0.62);
  add(ESC.x0, 0.62, -6.0, 0.62);
}
