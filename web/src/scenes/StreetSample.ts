import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { textBoard } from '../world/markers';
import { STATION_PACKS, buildStationBlock } from '../world/modularKit';
import type { GameScene, SceneContext, SceneParams, ProgressFn } from './types';

/** Stage-1 sample: one building + 20 m of street, same camera for before/after. */
export default class StreetSample implements GameScene<'streetsample'> {
  readonly id = 'streetsample' as const;
  readonly scene = new THREE.Scene();
  private ctx!: SceneContext;
  private variant: 'before' | 'after' = 'after';
  private sun?: THREE.DirectionalLight;
  private afterLight = false;
  private detail = false;
  private pack?: string;

  constructor(ctx: SceneContext) { this.ctx = ctx; }

  async load(p: SceneParams['streetsample'], progress: ProgressFn) {
    this.variant = p.variant; this.afterLight = p.variant === 'after' || p.lighting === 'dusk'; this.detail = p.variant === 'after'; this.pack = p.pack;
    const s = this.scene;
    s.background = new THREE.Color(this.afterLight ? 0x8a7a78 : 0x9aa0a6);
    s.fog = this.afterLight ? new THREE.FogExp2(0x9b8174, 0.018) : null;
    this.buildStreet();
    progress(0.55);
    if (this.afterLight) await this.loadDuskHdri();
    else this.buildFlatLight();
    progress(1);
  }

  private buildStreet() {
    const s = this.scene;
    const after = this.afterLight;
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x33302d, roughness: after ? 0.92 : 0.28, metalness: 0 });
    const walkMat = new THREE.MeshStandardMaterial({ color: 0x8f897d, roughness: 0.9 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshStandardMaterial({ color: 0x6b645b, roughness: 0.95 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.03; ground.receiveShadow = true; s.add(ground);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(11, 24), roadMat);
    road.rotation.x = -Math.PI / 2; road.position.set(2, 0.01, 0); road.receiveShadow = true; s.add(road);
    for (const x of [-3.8, 8.2]) {
      const walk = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.15, 24), walkMat);
      walk.position.set(x, 0.075, 0); walk.receiveShadow = true; walk.castShadow = after; s.add(walk);
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 24), new THREE.MeshStandardMaterial({ color: 0xcfc6b4, roughness: 0.8 }));
      curb.position.set(x + (x < 0 ? 1.1 : -1.1), 0.1, 0); curb.receiveShadow = true; s.add(curb);
    }
    for (let i = 0; i < 5; i++) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 2.4), new THREE.MeshStandardMaterial({ color: 0xd9d2bf, roughness: 0.85 }));
      dash.rotation.x = -Math.PI / 2; dash.position.set(2, 0.025, -9 + i * 4.5); s.add(dash);
    }
    if (this.detail && this.pack && STATION_PACKS[this.pack]) {
      const block = buildStationBlock(STATION_PACKS[this.pack]); block.position.set(-3.7, 0, -2); s.add(block);
    } else if (this.detail) this.buildDetailedBuilding(after);
    else {
      const wall = new THREE.MeshStandardMaterial({ color: 0xb4a084, roughness: 0.88 });
      const trim = new THREE.MeshStandardMaterial({ color: 0x6f6559, roughness: 0.82 });
      const b = new THREE.Mesh(new THREE.BoxGeometry(9, 19, 12), wall);
      b.position.set(-8.2, 9.5, -2); b.castShadow = after; b.receiveShadow = after; s.add(b);
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.5, 12.4), trim);
      parapet.position.set(-8.2, 19.25, -2); parapet.castShadow = after; s.add(parapet);
      const glass = new THREE.MeshStandardMaterial({ color: 0x1b2830, roughness: 0.12, metalness: 0.35, envMapIntensity: 1.2 });
      for (let f = 0; f < 5; f++) for (let w = 0; w < 3; w++) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.5, 2.0), glass);
        win.position.set(-3.66, 4.2 + f * 2.9, -6.0 + w * 3.1); s.add(win);
        const sill = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 2.2), trim);
        sill.position.set(-3.62, 3.42 + f * 2.9, -6.0 + w * 3.1); s.add(sill);
      }
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.4, 9), new THREE.MeshStandardMaterial({ color: 0x7d9297, roughness: 0.5 }));
      base.position.set(-3.64, 1.2, -2); s.add(base);
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.1, 1.2), new THREE.MeshStandardMaterial({ color: 0x24272a, roughness: 0.55 }));
      door.position.set(-3.55, 1.05, 0.4); s.add(door);
    }
  }

  /** Stage 2: recessed windows, frames, sills, storefront, awning, pipes, AC units. */
  private buildDetailedBuilding(after: boolean) {
    const s = this.scene;
    const wall = new THREE.MeshStandardMaterial({ color: 0xb7a58c, roughness: 0.86 });
    const wall2 = new THREE.MeshStandardMaterial({ color: 0xa28f77, roughness: 0.88 });
    const trim = new THREE.MeshStandardMaterial({ color: 0x5f574d, roughness: 0.8, metalness: 0.08 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x383b3b, roughness: 0.55, metalness: 0.35 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x172833, roughness: 0.08, metalness: 0.4, envMapIntensity: 1.5 });
    const litMat = new THREE.MeshStandardMaterial({ color: 0xffb166, emissive: 0xff9a4a, emissiveIntensity: 0.55, roughness: 0.45 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(9, 19, 12), wall);
    b.position.set(-8.2, 9.5, -2); b.castShadow = after; b.receiveShadow = after; s.add(b);
    // upper facade panel variation and floor bands
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.06, 8.4, 11.6), wall2);
    upper.position.set(-3.68, 13.6, -2); upper.receiveShadow = after; s.add(upper);
    for (const y of [3.2, 6.1, 9.0, 11.9, 14.8, 17.7]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 12.1), trim);
      band.position.set(-3.67, y, -2); band.castShadow = after; s.add(band);
    }
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.5, 12.5), trim);
    parapet.position.set(-8.2, 19.25, -2); parapet.castShadow = after; s.add(parapet);
    const coping = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.1, 12.7), new THREE.MeshStandardMaterial({ color: 0x9b9182, roughness: 0.7 }));
    coping.position.set(-8.2, 19.54, -2); s.add(coping);
    // vertical pilasters
    for (const z of [-7.4, 3.4]) {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.2, 16.0, 0.45), trim);
      pil.position.set(-3.62, 10.5, z); pil.castShadow = after; s.add(pil);
    }
    const floors = [4.05, 6.95, 9.85, 12.75, 15.65];
    for (let f = 0; f < floors.length; f++) for (let w = 0; w < 3; w++) {
      const y = floors[f], z = -5.6 + w * 3.15;
      // recessed backing, 20cm behind the facade
      const lit = (f * 3 + w) % 4 === 0;
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.65, 1.9), lit ? litMat : glassMat);
      back.position.set(-3.80, y, z); s.add(back);
      if (lit) {
        const curtain = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.5), new THREE.MeshStandardMaterial({ color: 0xd7b98d, roughness: 0.9, side: THREE.DoubleSide }));
        curtain.position.set(-3.7, y, z + 0.35); curtain.rotation.y = Math.PI / 2; s.add(curtain);
      }
      // reveal: top, bottom and two jambs; frame sits flush with facade
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 2.1), frameMat); top.position.set(-3.64, y + 0.88, z); top.castShadow = after; s.add(top);
      const bottom = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 2.1), frameMat); bottom.position.set(-3.64, y - 0.88, z); bottom.castShadow = after; s.add(bottom);
      for (const dz of [-1.0, 1.0]) { const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.76, 0.1), frameMat); jamb.position.set(-3.64, y, z + dz); jamb.castShadow = after; s.add(jamb); }
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 2.25), trim);
      sill.position.set(-3.52, y - 0.98, z); sill.castShadow = after; s.add(sill);
      // a few AC units and their grilles
      if ((f + w) % 3 === 0) {
        const ac = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.72), new THREE.MeshStandardMaterial({ color: 0xb9b6a9, roughness: 0.65, metalness: 0.25 }));
        ac.position.set(-3.32, y - 1.35, z + 0.35); ac.castShadow = after; s.add(ac);
        for (let g = 0; g < 3; g++) { const grill = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.36, 0.66), trim); grill.position.set(-3.04, y - 1.35, z + 0.35); s.add(grill); break; }
      }
    }
    // downpipes with brackets
    for (const z of [-7.55, 3.55]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 18, 8), new THREE.MeshStandardMaterial({ color: 0x4e4a43, roughness: 0.6, metalness: 0.35 }));
      pipe.position.set(-3.52, 9.4, z); pipe.castShadow = after; s.add(pipe);
      for (const y of [3.4, 8.1, 12.8, 17.2]) { const br = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.1), trim); br.position.set(-3.58, y, z); s.add(br); }
    }
    // ground floor storefront: dark frame, three glazed bays, recessed door, awning and sign
    // slim fascia, not a solid panel: the warm shop interior must show through the glazing
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.5, 11.8), new THREE.MeshStandardMaterial({ color: 0x2d3436, roughness: 0.55 }));
    fascia.position.set(-3.55, 3.0, -2); s.add(fascia);
    const bays = [-5.2, -2.2, 0.8];
    for (const z of bays) {
      const light = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 2.2), new THREE.MeshBasicMaterial({ color: 0xffc98e }));
      light.position.set(-3.56, 1.6, z); light.rotation.y = Math.PI / 2; s.add(light);
      const display = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.3, 2.5), new THREE.MeshStandardMaterial({ color: 0xcfe6ea, roughness: 0.05, metalness: 0.25, transparent: true, opacity: 0.28, envMapIntensity: 1.5 }));
      display.position.set(-3.47, 1.6, z); s.add(display);
      for (const dz of [-1.25, 1.25]) { const mull = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.5, 0.12), frameMat); mull.position.set(-3.42, 1.55, z + dz); mull.castShadow = after; s.add(mull); }
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.25, 2.6), trim); sill.position.set(-3.5, 0.4, z); s.add(sill);
    }
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.5, 1.55), frameMat);
    doorFrame.position.set(-3.50, 1.45, 3.35); doorFrame.castShadow = after; s.add(doorFrame);
    const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.2, 1.2), glassMat); doorGlass.position.set(-3.40, 1.45, 3.35); s.add(doorGlass);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 6), new THREE.MeshStandardMaterial({ color: 0xc8a866, roughness: 0.3, metalness: 0.8 })); handle.position.set(-3.31, 1.3, 3.0); s.add(handle);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.12, 10.8), new THREE.MeshStandardMaterial({ color: 0x9a5a3f, roughness: 0.8 }));
    awning.position.set(-2.95, 3.05, -2.2); awning.rotation.z = 0.08; awning.castShadow = after; s.add(awning);
    for (const z of [-7.0, 2.6]) { const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.2, 6), trim); rod.position.set(-3.55, 2.5, z); rod.rotation.z = Math.PI / 2; s.add(rod); }
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 0.88), new THREE.MeshStandardMaterial({ map: textBoard([{ text: 'CITY MART · 便利店', size: 46, color: '#f4ddb0', weight: 700 }, { text: 'OPEN 24H', size: 18, color: '#d8b57c' }], 768, 150, '#2e2723'), roughness: 0.55 }));
    sign.position.set(-3.38, 3.62, -2.2); sign.rotation.y = Math.PI / 2; s.add(sign);
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 1.6), trim); step.position.set(-3.2, 0.08, 3.35); s.add(step);
    const shopLight = new THREE.PointLight(0xffb56b, 8, 9, 1.8); shopLight.position.set(-2.7, 2.3, -2.2); s.add(shopLight);
    // roof equipment
    for (const [x, z, w, d] of [[-7.2, -5.2, 1.6, 1.1], [-9.0, 1.2, 2.2, 1.4]] as const) {
      const unit = new THREE.Mesh(new THREE.BoxGeometry(w, 0.65, d), new THREE.MeshStandardMaterial({ color: 0x8b877b, roughness: 0.7, metalness: 0.2 }));
      unit.position.set(x, 19.8, z); unit.castShadow = after; s.add(unit);
    }
  }

  private async loadDuskHdri() {
    const renderer = this.ctx.engine.renderer;
    const hdr = await new RGBELoader().loadAsync('/env/qwantani_dusk_2_puresky_1k.hdr');
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const pmrem = new THREE.PMREMGenerator(renderer); pmrem.compileEquirectangularShader();
    const rt = pmrem.fromEquirectangular(hdr);
    this.scene.environment = rt.texture; this.scene.environmentIntensity = 0.65;
    this.scene.background = this.duskSky();
    pmrem.dispose();
    const sun = new THREE.DirectionalLight(0xffb15e, 5.5);
    sun.position.set(-30, 9, -24); sun.target.position.set(-4, 0, 2); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -42; sun.shadow.camera.right = 42; sun.shadow.camera.top = 42; sun.shadow.camera.bottom = -42;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 80; sun.shadow.bias = -0.00025; sun.shadow.normalBias = 0.035; sun.shadow.radius = 3;
    this.scene.add(sun, sun.target); this.sun = sun;
    const fill = new THREE.DirectionalLight(0x86a7cf, 0.55); fill.position.set(12, 8, 16); fill.target.position.set(-4, 1, 0); this.scene.add(fill, fill.target);
    const bounce = new THREE.DirectionalLight(0xd69363, 0.55); bounce.position.set(8, 1, 8); bounce.target.position.set(-4, 1, 0); this.scene.add(bounce, bounce.target);
    this.scene.add(new THREE.HemisphereLight(0x9ebbd8, 0x6b5140, 0.18));
  }

  private duskSky() {
    const c = document.createElement('canvas'); c.width = 8; c.height = 256;
    const g = c.getContext('2d')!; const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#526f92'); gr.addColorStop(0.38, '#9d8f96'); gr.addColorStop(0.66, '#e5a273'); gr.addColorStop(1, '#f6c892');
    g.fillStyle = gr; g.fillRect(0, 0, 8, 256);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx;
  }

  private buildFlatLight() {
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.4));
    const d = new THREE.DirectionalLight(0xffffff, 0.8); d.position.set(10, 18, 12); this.scene.add(d);
  }

  enter() {
    const { player, engine, ui } = this.ctx;
    ui.showHud(false);
    player.opts.eyeHeight = 1.7;
    player.teleport(16, 16, 1.02, 0.035);
    player.position.y = 0.15;
    if (this.afterLight) {
      engine.setQuality('high');
      engine.setCityPost(true);
      engine.setSSAO({ kernelRadius: 16, minDistance: 0.002, maxDistance: 1.6 });
      engine.setLook({ toneMapping: THREE.ACESFilmicToneMapping, exposure: 1.05, bloom: { strength: 0.08, radius: 0.5, threshold: 1.2 } });
      engine.setGrade({ saturation: 1.06, contrast: 1.10, vignette: 0.14, shadowTint: [0.9, 0.96, 1.06], highlightTint: [1.08, 1.0, 0.9] });
    } else {
      engine.setCityPost(false);
      engine.setLook({ toneMapping: THREE.NeutralToneMapping, exposure: 1, bloom: null });
      engine.setGrade({ saturation: 1, contrast: 1, vignette: 0, tint: [1, 1, 1] });
    }
  }

  update() {}
  leave() { this.ctx.ui.showHud(false); }
  dispose() {}
}
