import * as THREE from 'three';
import type { FPController } from '../core/FPController';
import { Character, outfitFor } from './character';

/**
 * The player's own body in first person: the shared character model without its head, standing a
 * little behind the eye so that looking down shows the chest, both hands at the lower corners of the
 * view, the legs and shoes, and never the inside of the torso. Follows the walker's position and yaw;
 * steps are driven by the distance walked, so they match the camera bob.
 */
export class PlayerBody {
  readonly char = new Character(outfitFor('player'), 7);
  // eyes sit about 9 cm in front of the neck: the chest then shows at the bottom of the view when looking down
  private readonly back = 0.09;

  constructor() {
    this.char.fpArms = true;
    this.char.name = 'player_body';
    this.char.userData.persistent = true;   // 跨场景常驻，disposeObject 会跳过
    // own material, double-sided: where a scene's near plane cuts the chest (CityScene uses 0.22 m at street
    // level) the inside shows instead of a hole
    const m = (this.char.mesh.material as THREE.MeshStandardMaterial).clone();
    m.side = THREE.DoubleSide;
    this.char.mesh.material = m;
  }

  /** Keep the body in whatever scene is current (scenes clear themselves when disposed). */
  ensureIn(scene: THREE.Scene) {
    if (this.char.parent !== scene) scene.add(this.char);
  }

  update(dt: number, player: FPController) {
    const ch = this.char;
    const s = Math.sin(player.yaw), c = Math.cos(player.yaw);
    ch.position.set(player.position.x + s * this.back, player.position.y, player.position.z + c * this.back);
    ch.rotation.y = player.yaw;
    const speed = Math.hypot(player.velocity.x, player.velocity.z);
    // on a moving escalator the raised "ride" pose put the chest/arms right in front of the
    // near plane, reading as a giant brown panel. Hide the first-person body while riding.
    ch.visible = player.posture !== 'ride';
    ch.activity = player.posture === 'sit' ? 'sit' : player.posture === 'ride' && speed < 1.2 ? 'ride' : speed > 0.25 ? 'walk' : 'idle';
    ch.speed = speed;
    ch.stride = player.stride;
    ch.update(dt);
  }
}
