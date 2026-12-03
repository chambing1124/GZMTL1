import * as THREE from 'three';
import type { GameScene, SceneContext, SceneParams, ProgressFn } from './types';
import { takeCar, carryCar } from './carCarry';
import { textBoard } from '../world/markers';

/** Generic platform stop for the 10 stations without a full content pack. */
export default class StopScene implements GameScene<'stop'> {
  readonly id = 'stop' as const;
  readonly scene = new THREE.Scene();
  private ctx!: SceneContext;
  private params!: SceneParams['stop'];
  private car: THREE.Group | null = null;
  private t = 0;
  private prep: any = null;
  private transitioning = false;

  constructor(ctx: SceneContext) { this.ctx = ctx; }

  async load(p: SceneParams['stop'], progress: ProgressFn) {
    this.params = p;
    this.scene.background = new THREE.Color(0x11171a);
    this.scene.fog = new THREE.Fog(0x11171a, 35, 170);
    const kit = await this.ctx.assets.gltf('/assets/export/kit/SM_platform_underground.glb').catch(() => null);
    if (kit) {
      const root = kit.scene.clone(true); root.position.set(-72.3, -8.6, 0); this.scene.add(root);
    } else {
      const floor = new THREE.Mesh(new THREE.BoxGeometry(140, 0.3, 16), new THREE.MeshStandardMaterial({ color: 0xb9b5aa, roughness: 0.9 }));
      floor.position.set(0, -8.6, 0); this.scene.add(floor);
    }
    const name = this.ctx.line.stations.find((x) => x.key === p.station)?.name?.zh || p.station;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.2), new THREE.MeshStandardMaterial({ map: textBoard([{ text: name + '站', size: 58, color: '#f4eddc', weight: 700 }, { text: 'LINE 1 · 通过', size: 18, color: '#c4d0cc' }], 768, 160, '#25343a'), roughness: 0.6, side: THREE.DoubleSide }));
    sign.position.set(-8, -4.4, -5.5); sign.rotation.y = 0.15; this.scene.add(sign);
    for (const x of [-28, -8, 12]) { const l = new THREE.PointLight(0xffe0b0, 10, 40, 1.5); l.position.set(x, -3.2, 0); this.scene.add(l); }
    this.scene.add(new THREE.HemisphereLight(0x91a7b8, 0x3a3129, 0.5));
    progress(1);
  }

  enter() {
    const { player, ui, engine } = this.ctx;
    const car = takeCar();
    if (car) { car.removeFromParent(); car.position.set(0, -8.6, 0); this.scene.add(car); this.car = car; }
    player.teleport(0, 0, -Math.PI / 2, 0); player.position.y = -8.6;
    player.bounds = { minX: -7, maxX: 7, minZ: -1.4, maxZ: 1.4 };
    ui.showHud(true);
    const name = this.ctx.line.stations.find((x) => x.key === this.params.station)?.name?.zh || this.params.station;
    ui.setLocation({ zh: name + '站 · 通过', en: name + ' · passing stop' }, { zh: '列车停靠', en: 'Train stopping' });
    ui.toast(name + '站 到站，本次停靠', 'info', 3200);
    engine.setLook({ toneMapping: THREE.ACESFilmicToneMapping, exposure: 1.0, bloom: null });
  }

  private prepareNext() {
    const p = this.params;
    if (p.remaining.length > 0) {
      this.prep = this.ctx.nav.prepare('stop', { station: p.remaining[0], remaining: p.remaining.slice(1), destination: p.destination });
    } else {
      this.prep = this.ctx.nav.prepare('stationworld', { station: p.destination, start: 'platform' });
      (this.prep.params as any).handoff = true;
    }
  }

  update(dt: number) {
    if (this.transitioning) return;
    this.t += dt;
    if (this.t > 3 && !this.prep) this.prepareNext();
    if (this.prep?.state === 'ready' && this.t > 6) {
      this.transitioning = true;
      if (this.car) carryCar(this.car);
      this.ctx.nav.handoff(this.prep, { blink: false });
    }
  }

  leave() { this.ctx.ui.setLocation({ zh: '', en: '' }, { zh: '', en: '' }); }
  dispose() {}
}
