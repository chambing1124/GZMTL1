import * as THREE from 'three';

/**
 * 整组显隐，但**不让灯光进出场景**。
 * 直接 group.visible = false 会把组里的灯一起隐藏，three.js 的灯光数组随之变化，
 * 每次都要重新编译着色器（走动时出现 1~3 秒卡顿）。
 * 这里把灯固定保留、只把强度归零，网格照常隐显。
 */
export function setGroupVisible(group: THREE.Object3D | null, visible: boolean): void {
  if (!group) return;
  // A hidden parent also hides all its lights, regardless of each light.visible.
  // Mesh visibility below carries the switch; keep the container resident.
  group.visible = true;
  group.traverse((o) => {
    const l = o as THREE.Light & { isLight?: boolean };
    if (l.isLight) {
      const anyL = l as any;
      if (anyL.userData.baseIntensity === undefined) anyL.userData.baseIntensity = l.intensity;
      l.intensity = visible ? (anyL.userData.baseIntensity as number) : 0;
      l.visible = true;
      return;
    }
    const m = o as THREE.Mesh;
    if (m.isMesh) m.visible = visible;
  });
}
