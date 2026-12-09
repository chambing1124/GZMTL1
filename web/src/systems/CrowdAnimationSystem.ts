import type { Character } from '../world/character';

/** Animation cadence only: navigation and collision continue at the simulation rate. */
export class CrowdAnimationSystem {
  private pending = new WeakMap<Character, number>();

  update(character: Character, dt: number, viewer: { x: number; y: number; z: number }) {
    const p = character.position;
    const distance2 = (p.x - viewer.x) ** 2 + (p.y - viewer.y) ** 2 + (p.z - viewer.z) ** 2;
    character.mesh.castShadow = !character.outfit.headless && distance2 < 30 * 30;
    if (!character.visible || distance2 > 60 * 60) {
      character.ensurePosed();
      this.pending.delete(character);
      return;
    }
    const interval = distance2 < 10 * 10 ? 0 : distance2 < 30 * 30 ? 1 / 30 : 1 / 10;
    const elapsed = (this.pending.get(character) ?? 0) + Math.max(0, dt);
    if (elapsed + 1e-9 >= interval) {
      character.update(elapsed);
      this.pending.set(character, 0);
    } else {
      character.ensurePosed();
      this.pending.set(character, elapsed);
    }
  }
}

/** Call after movement/collision so waiting and blocked pedestrians do not walk in place. */
export function syncWalkMotion(character: Character, oldX: number, oldZ: number, dt: number) {
  const dx = character.position.x - oldX, dz = character.position.z - oldZ;
  const moved = Math.hypot(dx, dz);
  character.stride = (character.stride ?? 0) + moved;
  character.speed = dt > 0 ? moved / dt : 0;
  return moved;
}
