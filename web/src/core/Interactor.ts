import * as THREE from 'three';

export type InteractKind = 'info' | 'checkin' | 'shop' | 'exit' | 'board' | 'door' | 'product' | 'talk' | 'generic';

export interface Interactable {
  id: string;
  kind: InteractKind;
  /** World position of the hotspot centre. */
  position: THREE.Vector3;
  /** Activation distance on the ground plane (m). */
  radius: number;
  /** Prompt text (already localised at call time). */
  label: () => string;
  onActivate: () => void;
  enabled?: () => boolean;
  /** Require the player to roughly face the hotspot (default true). */
  needsFacing?: boolean;
}

/**
 * Picks the best hotspot each frame (closest within radius, roughly in view) and reports it,
 * so the UI can show a "Press E" prompt / touch action button.
 */
export class Interactor {
  /** 只读清单：供测试脚本枚举当前所有交互点 */
  list(): { id: string; label: string; x: number; y: number; z: number }[] {
    return [...this.items.values()].map((it) => {
      const p = it.position;
      let label = '';
      try { label = typeof it.label === 'function' ? it.label() : String(it.label ?? ''); } catch { label = ''; }
      return { id: it.id, label, x: p.x, y: p.y, z: p.z };
    });
  }

  private items = new Map<string, Interactable>();
  focused: Interactable | null = null;
  onFocus: (it: Interactable | null) => void = () => {};
  private tmp = new THREE.Vector3();
  private fwd = new THREE.Vector3();

  add(it: Interactable) {
    this.items.set(it.id, it);
  }
  remove(id: string) {
    this.items.delete(id);
    if (this.focused?.id === id) this.setFocus(null);
  }
  clear() {
    this.items.clear();
    this.setFocus(null);
  }
  all() {
    return [...this.items.values()];
  }

  update(camera: THREE.Camera, feet: THREE.Vector3) {
    camera.getWorldDirection(this.fwd);
    this.fwd.y = 0;
    this.fwd.normalize();
    let best: Interactable | null = null;
    let bestScore = Infinity;
    for (const it of this.items.values()) {
      if (it.enabled && !it.enabled()) continue;
      const dx = it.position.x - feet.x, dz = it.position.z - feet.z;
      const d = Math.hypot(dx, dz);
      if (d > it.radius) continue;
      let facing = 1;
      if (it.needsFacing !== false && d > 0.6) {
        this.tmp.set(dx / d, 0, dz / d);
        facing = this.tmp.dot(this.fwd);
        if (facing < 0.55) continue; // ~56 deg half-angle
      }
      const score = d * (2 - facing);
      if (score < bestScore) {
        bestScore = score;
        best = it;
      }
    }
    if (best !== this.focused) this.setFocus(best);
  }

  activate(): boolean {
    if (!this.focused) return false;
    this.focused.onActivate();
    return true;
  }

  private setFocus(it: Interactable | null) {
    this.focused = it;
    this.onFocus(it);
  }
}
