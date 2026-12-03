import * as THREE from 'three';
import type { NpcDef } from '../api/types';
import { Character, HEAD_TOP, outfitFor, type Activity, type Role } from './character';

/** content roles -> character outfits */
const ROLE: Record<string, Role> = {
  staff: 'staff',
  clerk: 'clerk',
  waiter: 'waiter',
  chef: 'chef',
  owner: 'owner',
  guide: 'guide',
  tourist: 'tourist',
  passerby: 'passenger',
  passenger: 'passenger',
};

let bubbleTex: THREE.CanvasTexture | null = null;
/** speech-bubble icon shown above NPCs the player can talk to */
function bubble(): THREE.CanvasTexture {
  if (bubbleTex) return bubbleTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(20,22,25,0.88)';
  g.beginPath();
  g.arc(64, 56, 46, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.moveTo(48, 96);
  g.lineTo(64, 122);
  g.lineTo(78, 96);
  g.fill();
  g.strokeStyle = '#f3d03e';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(64, 56, 46, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#f3d03e';
  for (const x of [42, 64, 86]) {
    g.beginPath();
    g.arc(x, 56, 7, 0, Math.PI * 2);
    g.fill();
  }
  bubbleTex = new THREE.CanvasTexture(c);
  bubbleTex.colorSpace = THREE.SRGBColorSpace;
  bubbleTex.userData.shared = true;
  return bubbleTex;
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * An NPC from content: a full low-poly character (shared model, outfit by role) with an idle loop,
 * turning to face and gesturing at the player when they come close. NPCs with a dialogue carry a
 * speech-bubble icon above the head that brightens within talking range.
 */
export class NpcFigure extends THREE.Group {
  readonly character: Character;
  private icon: THREE.Sprite | null = null;
  private lastT = -1;
  private idle: Activity;

  constructor(readonly def: NpcDef) {
    super();
    const seed = hash(def.id);
    const role = ROLE[def.role] ?? 'passenger';
    this.character = new Character(outfitFor(role, seed), seed);
    this.idle = role === 'staff' || role === 'guide' ? 'wait' : 'idle';
    this.character.activity = this.idle;
    this.add(this.character);
    if (def.dialog) {
      this.icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: bubble(), transparent: true, depthWrite: false, opacity: 0.55, fog: false, toneMapped: false }));
      this.icon.scale.setScalar(0.34);
      this.icon.position.y = HEAD_TOP * this.character.outfit.height + 0.3;
      this.icon.renderOrder = 5;
      this.add(this.icon);
    }
    this.name = 'NPC_' + def.id;
  }

  /** t = scene time (s); lookAt = the player's position when close (scenes pass it within ~5 m) */
  update(t: number, lookAt?: THREE.Vector3) {
    const dt = this.lastT < 0 ? 0 : Math.min(0.1, Math.max(0, t - this.lastT));
    this.lastT = t;
    if (lookAt) {
      // turn to face the player (smoothly) and talk with the hands a little
      const dx = lookAt.x - this.position.x, dz = lookAt.z - this.position.z;
      const target = Math.atan2(-dx, -dz);
      let d = target - this.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.rotation.y += d * Math.min(1, dt * 5);
      this.character.activity = Math.hypot(dx, dz) < 3.2 && this.def.dialog ? 'talk' : this.idle;
    } else this.character.activity = this.idle;
    this.character.update(dt);
    if (this.icon) {
      const m = this.icon.material as THREE.SpriteMaterial;
      m.opacity += ((lookAt ? 1 : 0.5) - m.opacity) * Math.min(1, dt * 4);
      this.icon.position.y = HEAD_TOP * this.character.outfit.height + 0.3 + Math.sin(t * 2) * 0.03;
    }
  }

  override dispose() {
    this.character.dispose();
    (this.icon?.material as THREE.Material | undefined)?.dispose();
  }
}
