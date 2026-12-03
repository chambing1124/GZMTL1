import type * as THREE from 'three';

let carried: THREE.Group | null = null;

/** Detach the live RideScene car group so StationWorld can adopt the same object. */
export function carryCar(group: THREE.Group) {
  group.removeFromParent();
  carried = group;
}

export function takeCar(): THREE.Group | null {
  const c = carried; carried = null; return c;
}
