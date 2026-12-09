import * as THREE from 'three';
import type { GameScene, SceneContext, SceneParams, ProgressFn } from './types';
import type { NpcDef, Station } from '../api/types';
import { CollisionWorld } from '../core/Collision';
import { disposeObject } from '../core/Assets';
import { compassToYaw, tileToWorld } from '../core/geo';
import { i18n, t, L } from '../core/i18n';
import { TileBuilder } from '../world/city/TileBuilder';
import type { UrbanPlan } from '../world/city/urbanTypes';
import type { Tile, XY } from '../world/city/tileTypes';
import { Occupancy, buildProps, type PropsResult } from '../world/city/props';
import { buildEntrance } from '../world/city/entrance';
import { buildLandmarks } from '../world/city/landmarks';
import { Sky, DUSK_SKY, CITY_DUSK } from '../world/sky';
import { DaySky, GTA_DAY, GTA_LOOK, loadDayEnv } from '../world/daySky';
import { applyCityProfile } from '../world/city/cityMaterials';
import { applyCityPbr, loadCityPbr, type CityPbr } from '../world/city/cityPbr';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { DEFAULT_LOOK } from '../core/Engine';
import { DUSK, DUSK_LOOK, bindDuskEnv, loadDuskEnv, tickWater } from '../world/dusk';
import { buildChenjiaci } from '../photo/chenjiaciVista';
import { Beacon, textBoard } from '../world/markers';
import { openInfo } from '../ui/panels/info';
import { Minimap } from '../ui/minimap';
import { yawToCompass } from '../core/geo';
import { NpcFigure } from '../world/npc';
import { openDialog } from '../ui/panels/dialog';
import { openShop, type ShopCtx } from '../ui/panels/shop';
import { Guide, NavGrid, type GuideGoal } from '../world/guide';
import { curvedEaveGeometry, curvedRoofGeometry } from '../world/templeRoof';

/** Street scene outside the chosen exit, generated from the station's OSM tile + content. */
export class CityScene implements GameScene<'city'> {
  readonly id = 'city' as const;
  readonly scene = new THREE.Scene();
  private collision = new CollisionWorld(8);
  /** world position of the street spawn, used by the station-world composition */
  spawnWorld = new THREE.Vector3();
  get collisionWorld() { return this.collision; }
  private sky!: Sky | DaySky;
  streetPbr: CityPbr | null = null;
  private lightMode?: 'day'|'dusk';
  private hdr:THREE.Texture|null=null;
  private dayHdr:THREE.Texture|null=null;
  /** three.js Water.js surface for the Pearl River (reflection target 512) */
  private templeGate: THREE.Object3D | null = null;
  private water: THREE.Mesh | null = null;
  private waterNormals: THREE.Texture | null = null;
  private dust: THREE.Points | null = null;
  private offLighting?:()=>void;
  private cullFurniture?:(camera:THREE.Vector3)=>void;
  /** walkable height inside landmarks (raised floors, steps); null elsewhere */
  private floorAt: (x: number, z: number, fromY: number) => number | null = () => null;
  private props: PropsResult | null = null;
  private beacons: Beacon[] = [];
  private station!: Station;
  private params!: SceneParams['city'];
  private tile!: Tile;
  private cameraClip: [number, number] = [.05, 2500];
  private minimap: Minimap | null = null;
  /** wayfinding (item 5): route grid over the streets, the guide, and the spots already stamped */
  private grid: NavGrid | null = null;
  private guide: Guide | null = null;
  private stamped = new Set<string>();
  /** city NPCs (item 7: Chen Hall guide and tourists) */
  private npcs: NpcFigure[] = [];

  constructor(private readonly ctx: SceneContext, private readonly embeddedSky?: Sky) {}

  async load(p: SceneParams['city'], progress: ProgressFn) {
    this.params = p;
    const { assets, api, engine } = this.ctx;
    this.station = await api.station(p.station);
    progress(0.05);
    const key=this.station.tile || p.station;
    const [source,plan] = await Promise.all([assets.json<Tile>(`/tiles/${key}.json`),assets.json<UrbanPlan>(`/tiles/urban/${key}.json`)]);
    const tile={...source,buildings:plan.buildings};
    this.tile={...tile,areas:[...tile.areas,...plan.gardens.map((g,i)=>({...g,id:-i-1,kind:'grass',name:''}))]};
    const pbr = await loadCityPbr(assets).catch(() => null);
    this.streetPbr = pbr;
    this.templeGate = await assets.gltf('/assets/export/guangxiao/guangxiao_gate.glb').then((g) => g.scene).catch(() => null);
    progress(0.12);

    if (this.embeddedSky) {
      this.sky = this.embeddedSky;
      this.lightMode = this.ctx.store.settings.cityLook === 'dusk' ? 'dusk' : 'day';
      this.sky.addTo(this.scene, engine.renderer, true, 128);
    } else {
      [this.hdr, this.dayHdr] = await Promise.all([
        loadDuskEnv(engine.renderer).catch(() => null),
        loadDayEnv(engine.renderer).catch(() => null),
      ]);
      this.setLighting(this.lookFor(this.ctx.store.settings.cityLook), false);
    }

    const lm = await buildLandmarks({ assets, station: this.station, tile, collision: this.collision });
    const builder = new TileBuilder(assets, engine.maxAnisotropy);
    tile.buildings=tile.buildings.filter(b=>!lm.replaces.has(b.id));
    this.tile.buildings=tile.buildings;
    const built = await builder.build(tile, { ...plan, buildings:tile.buildings }, this.collision, (f) => progress(0.12 + f * 0.6));
    this.scene.add(built, lm.group);
    if (pbr) applyCityPbr(built, pbr);
    await this.addWater(built);
    built.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || /Pavement|Asphalt|Markings|^Water$|Regional land|Regional streets/.test(m.name)) return;
      m.castShadow = true;
      m.receiveShadow = true;
    });
    this.addWindowModules();
    this.addFacadeDetails();
    this.addStreetDetails();
    this.addAwnings();
    this.addCars();
    this.addNearACs();
    await this.addExitForecourt();
    this.addGrimeDecals();
    this.addDistanceLayers();
    this.addLightShafts();
    this.cullFurniture=built.userData.updateProps;
    this.floorAt = lm.floorAt;
    // per-class envMapIntensity (glass / concrete / ground / water); falls back to the sky dome's PMREM
    applyCityProfile(built, this.lightMode!);
    const bound = this.scene.environment;
    if (bound) bindDuskEnv(built, bound);

    // entrances: the open exit gets the full canopy; other exits get a totem-sized marker
    const spawn = p.spawn;
    const yaw = compassToYaw(spawn.heading);
    const back = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)); // behind the player
    const sp = tileToWorld(spawn.x, spawn.y);
    this.spawnWorld.set(sp.x, 0, sp.z);
    const ent = await buildEntrance(assets, p.station, p.exitRef, this.collision, {
      x: sp.x + back.x * 6.2,
      z: sp.z + back.z * 6.2,
      // opening (-Z local) must face the player's heading
      yaw,
    });
    this.scene.add(ent);
    progress(0.78);

    const lmFront: XY[] = (this.station.landmarks as any[]).filter((l) => l.replaceRadius).flatMap((l) => {
      const a = ((l.heading ?? 180) * Math.PI) / 180;
      return [0, 15, 30, 45, 60].map((d) => [l.x + Math.sin(a) * (l.replaceRadius + d), l.y + Math.cos(a) * (l.replaceRadius + d)] as XY);
    });
    const avoid: XY[] = [...lmFront, [spawn.x, spawn.y], ...this.station.infoPoints.map((i) => [i.x, i.y] as XY), ...this.station.checkinSpots.map((c) => [c.x, c.y] as XY), ...this.station.shops.map((s) => [s.x, s.y] as XY)];
    const occ = new Occupancy([...tile.buildings.map(b => b.poly), ...lm.footprints, ...plan.noProps.map(a => a.poly)], tile.roads);
    this.props = buildProps(tile, occ, { avoid, people: engine.quality === 'low' ? 50 : 100 });
    this.scene.add(this.props.group);
    progress(0.88);

    this.addHotspots();
    await this.addShopFronts();
    await this.addNpcs();
    this.boundary(tile.half - 4);
    this.grid = this.buildGrid();
    // warm the first check-in distance field during the loading screen instead of the first guide frame
    const c0 = this.station.checkinSpots[0];
    if (c0) this.grid.field(c0.x, -c0.y);
    progress(1);
  }

  /**
   * Batch facade detail for the OSM blocks: outdoor AC units, downpipes and rooftop water tanks.
   * One InstancedMesh per type, so 1,000 details cost three draw calls. Deterministic per building.
   */
  private addFacadeDetails() {
    const lm = (this.station.landmarks as any[]) ?? [];
    const acMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a0, roughness: 0.7, metalness: 0.15 });
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x6f7473, roughness: 0.75, metalness: 0.25 });
    const tankMat = new THREE.MeshStandardMaterial({ color: 0xb9b5a8, roughness: 0.8, metalness: 0.1 });
    const acs: THREE.Matrix4[] = [], pipes: THREE.Matrix4[] = [], tanks: THREE.Matrix4[] = [];
    const tmp = new THREE.Object3D();
    let seed = 1337;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (const b of this.tile.buildings) {
      const h = b.h || 8;
      const poly = b.poly;
      if (!poly || poly.length < 3 || h < 6) continue;
      const cx = poly.reduce((a, p) => a + p[0], 0) / poly.length;
      const cy = poly.reduce((a, p) => a + p[1], 0) / poly.length;
      if (lm.some((l) => Math.hypot(cx - l.x, cy - l.y) < (l.replaceRadius || 0))) continue;
      const n = h > 18 ? 5 : h > 10 ? 3 : 2;
      for (let k = 0; k < n; k++) {
        const i = Math.floor(rand() * poly.length);
        const a = poly[i], c = poly[(i + 1) % poly.length];
        const ex = c[0] - a[0], ey = c[1] - a[1];
        const el = Math.hypot(ex, ey) || 1;
        if (el < 3) continue;
        const t = 0.25 + rand() * 0.5;
        const px = a[0] + ex * t, py = a[1] + ey * t;
        let nx = -ey / el, ny = ex / el;
        // choose the side that is outside the footprint (otherwise both boxes sit inside the block)
        const inPoly = (x: number, y: number) => {
          let inside = false;
          for (let ii = 0, jj = poly.length - 1; ii < poly.length; jj = ii++) {
            const xi = poly[ii][0], yi = poly[ii][1], xj = poly[jj][0], yj = poly[jj][1];
            if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
          }
          return inside;
        };
        if (inPoly(px + nx * 0.8, py + ny * 0.8)) { nx = -nx; ny = -ny; }
        const y = 3.2 + rand() * Math.max(2, h - 5);
        tmp.position.set(px + nx * 0.66, y, -(py + ny * 0.66));
        tmp.rotation.set(0, Math.atan2(nx, -ny), 0);
        tmp.scale.set(1.1 + rand() * 0.4, 0.65 + rand() * 0.15, 0.62);
        tmp.updateMatrix();
        acs.push(tmp.matrix.clone());
        tmp.position.set(px + nx * 0.66, Math.min(h - 1.4, y + 2.2), -(py + ny * 0.66));
        tmp.updateMatrix();
        acs.push(tmp.matrix.clone());
      }
      if (h > 10) {
        const a = poly[0];
        tmp.position.set(a[0] + 0.3, h / 2, -a[1]);
        tmp.rotation.set(0, 0, 0);
        tmp.scale.set(1, h, 1);
        tmp.updateMatrix();
        pipes.push(tmp.matrix.clone());
      }
      if (h > 15 && rand() > 0.45 && Math.abs(cx) < (this.tile.half || 600) && Math.abs(cy) < (this.tile.half || 600)) {
        tmp.position.set(cx, h + 0.9, -cy);
        tmp.rotation.set(0, rand() * Math.PI, 0);
        tmp.scale.set(1, 1, 1);
        tmp.updateMatrix();
        tanks.push(tmp.matrix.clone());
      }
    }
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[], name: string) => {
      if (!mats.length) return;
      const im = new THREE.InstancedMesh(geo, mat, mats.length);
      im.name = name;
      im.castShadow = false;
      im.receiveShadow = true;
      mats.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      this.scene.add(im);
    };
    add(new THREE.BoxGeometry(1, 1, 1), acMat, acs, 'AC units');
    add(new THREE.CylinderGeometry(0.07, 0.07, 1, 6), pipeMat, pipes, 'Downpipes');
    add(new THREE.CylinderGeometry(0.75, 0.75, 1.6, 12), tankMat, tanks, 'Roof tanks');
  }

  /** manholes, leaves, a few facade ads and dust motes: the small imperfections that sell scale */
  private addStreetDetails() {
    const roads = this.tile.roads || [];
    const man: THREE.Matrix4[] = [], leaves: THREE.Matrix4[] = [];
    const tmp = new THREE.Object3D();
    let seed = 4242;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (const r of roads) {
      if (r.bridge || !r.pts || r.pts.length < 2) continue;
      for (let k = 0; k < Math.min(3, r.pts.length - 1); k++) {
        const a = r.pts[k], b = r.pts[k + 1];
        const t = 0.2 + rand() * 0.6;
        const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
        if (rand() > 0.55) {
          tmp.position.set(x, 0.018, -y);
          tmp.rotation.set(0, rand() * Math.PI, 0);
          tmp.scale.setScalar(0.8 + rand() * 0.4);
          tmp.updateMatrix();
          man.push(tmp.matrix.clone());
        }
        const side = rand() > 0.5 ? 1 : -1;
        for (let i = 0; i < 2; i++) {
          tmp.position.set(x + side * (r.w / 2 + 1 + rand() * 3), 0.026, -(y + (rand() - 0.5) * 4));
          tmp.rotation.set(0, rand() * Math.PI, 0);
          tmp.scale.set(0.7 + rand() * 0.8, 0.7 + rand() * 0.8, 1);
          tmp.updateMatrix();
          leaves.push(tmp.matrix.clone());
        }
      }
    }
    const manholeMat = new THREE.MeshStandardMaterial({ color: 0x2c2d2b, roughness: 0.6, metalness: 0.45 });
    const addInst = (geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[], name: string, colors?: THREE.Color[]) => {
      if (!mats.length) return null;
      const im = new THREE.InstancedMesh(geo, mat, mats.length);
      im.name = name;
      mats.forEach((m, i) => im.setMatrixAt(i, m));
      if (colors) colors.forEach((c, i) => im.setColorAt(i, c));
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.receiveShadow = true;
      this.scene.add(im);
      return im;
    };
    addInst(new THREE.CircleGeometry(0.38, 14).rotateX(-Math.PI / 2), manholeMat, man.slice(0, 140), 'Manholes');
    const puddleMats: THREE.Matrix4[] = [];
    for (const r of roads) {
      if (r.bridge || !r.pts || r.pts.length < 2) continue;
      if (rand() > 0.32) continue;
      const a = r.pts[0], b = r.pts[1];
      const t = 0.2 + rand() * 0.6;
      tmp.position.set(a[0] + (b[0] - a[0]) * t, 0.022, -(a[1] + (b[1] - a[1]) * t));
      tmp.rotation.set(0, rand() * Math.PI, 0);
      tmp.scale.set(0.6 + rand() * 1.6, 0.4 + rand() * 0.9, 1);
      tmp.updateMatrix();
      puddleMats.push(tmp.matrix.clone());
      if (puddleMats.length >= 34) break;
    }
    addInst(new THREE.CircleGeometry(1.0, 18).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1a252a, roughness: 0.06, metalness: 0.55, transparent: true, opacity: 0.62, depthWrite: false }), puddleMats, 'Puddles');
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide });
    const leafColors = leaves.map((_, i) => new THREE.Color([0x8a6a2f, 0x6f7a3a, 0x9a5a36, 0x5d6b36][i % 4]));
    const leafMesh = addInst(new THREE.PlaneGeometry(0.2, 0.1).rotateX(-Math.PI / 2), leafMat, leaves.slice(0, 260), 'Leaves', leafColors);
    if (leafMesh) leafMesh.castShadow = false;

    // a handful of facade ad boards (one shared poster texture, repeated)
    if (this.station.key !== 'XL') {
    const adTex = textBoard(
      [
        { text: '广州 · 天河', size: 96, color: '#f5e7c4', weight: 700 },
        { text: '地铁 1 号线 · 城市漫游', size: 40, color: '#e8d7b0' },
      ],
      512,
      256,
      '#8a2f2a',
    );
    const adMat = new THREE.MeshStandardMaterial({ map: adTex, roughness: 0.55, emissive: 0xffffff, emissiveMap: adTex, emissiveIntensity: 0.16 });
    let ads = 0;
    for (const b of this.tile.buildings) {
      if (ads >= 28 || !b.poly || b.poly.length < 3 || (b.h || 0) < 10) continue;
      if (rand() > 0.18) continue;
      const a = b.poly[0], c = b.poly[1];
      const ex = c[0] - a[0], ey = c[1] - a[1], el = Math.hypot(ex, ey) || 1;
      if (el < 6) continue;
      const nx = -ey / el, ny = ex / el;
      const px = a[0] + ex * 0.5 + nx * 0.4, py = a[1] + ey * 0.5 + ny * 0.4;
      const ad = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.0), adMat);
      ad.position.set(px, 6 + rand() * Math.min(10, (b.h || 12) - 7), -py);
      ad.rotation.y = Math.atan2(nx, -ny);
      this.scene.add(ad);
      ads++;
    }
    }

    // blue construction hoarding at the ground floor, as in the Guangzhou street reference
    {
      const mats: THREE.Matrix4[] = [];
      const tmp2 = new THREE.Object3D();
      for (const b of this.tile.buildings) {
        if (mats.length >= 54 || !b.poly || b.poly.length < 3 || (b.h || 0) < 6) continue;
        const cx = b.poly.reduce((a, q) => a + q[0], 0) / b.poly.length;
        const cy = b.poly.reduce((a, q) => a + q[1], 0) / b.poly.length;
        if (Math.hypot(cx, cy) > 260 || rand() > 0.5) continue;
        const i = Math.floor(rand() * b.poly.length);
        const a = b.poly[i], d = b.poly[(i + 1) % b.poly.length];
        const ex = d[0] - a[0], ey = d[1] - a[1], el = Math.hypot(ex, ey) || 1;
        if (el < 5) continue;
        const nx = -ey / el, ny = ex / el;
        const w = Math.min(el - 0.6, 5.4);
        tmp2.position.set(a[0] + ex * 0.5 + nx * 0.07, 1.55, -(a[1] + ey * 0.5 + ny * 0.07));
        tmp2.rotation.set(0, Math.atan2(nx, -ny), 0);
        tmp2.scale.set(w, 2.5, 1);
        tmp2.updateMatrix();
        mats.push(tmp2.matrix.clone());
      }
      if (mats.length) {
        const hoard = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x2d6b93, roughness: 0.48, metalness: 0.05, side: THREE.DoubleSide }), mats.length);
        hoard.name = 'Blue hoarding';
        mats.forEach((m, i) => hoard.setMatrixAt(i, m));
        hoard.instanceMatrix.needsUpdate = true;
        hoard.receiveShadow = true;
        this.scene.add(hoard);
      }
    }

    // irregular, dark, wet-stone puddle in the lower-right foreground (no chrome disc)
    {
      const sp = this.params?.spawn;
      if (sp) {
        const wpos = tileToWorld(sp.x, sp.y);
        const yaw = compassToYaw(sp.heading);
        const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
        const rx = -fz, rz = fx;
        const cx = wpos.x + fx * 5.0 + rx * 3.2;
        const cz = wpos.z + fz * 5.0 + rz * 3.2;
        const shape = new THREE.Shape();
        const N = 22;
        for (let i = 0; i < N; i++) {
          const a = (i / N) * Math.PI * 2;
          const r = 3.0 + Math.sin(i * 2.3) * 0.5 + Math.cos(i * 1.7) * 0.35;
          const x = Math.cos(a) * r * 1.5, y = Math.sin(a) * r * 0.75;
          if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
        }
        shape.closePath();
        const geo = new THREE.ShapeGeometry(shape); geo.rotateX(-Math.PI / 2);
        const pn = this.waterNormals ? this.waterNormals.clone() : null;
        if (pn) { pn.repeat.set(2, 2); pn.needsUpdate = true; }
        const mat = new THREE.MeshPhysicalMaterial({ color: 0x050a0c, roughness: 0.1, metalness: 0.0, clearcoat: 0.65, clearcoatRoughness: 0.06, transparent: true, opacity: 0.84, envMapIntensity: 0.08, normalMap: pn ?? undefined, normalScale: new THREE.Vector2(0.35, 0.35), side: THREE.DoubleSide });
        const p = new THREE.Mesh(geo, mat);
        p.position.set(cx, 0.142, cz); p.rotation.y = yaw; this.scene.add(p);
        const feather = new THREE.Mesh(geo.clone(), new THREE.MeshBasicMaterial({ color: 0x121412, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide }));
        feather.position.set(cx, 0.138, cz); feather.rotation.y = yaw; feather.scale.set(1.12, 1, 1.12); this.scene.add(feather);
      }
    }

    // dark base-of-wall AO band: makes the block sit on the ground instead of floating
    {
      const c = document.createElement('canvas'); c.width = 8; c.height = 64;
      const g = c.getContext('2d')!;
      const gr = g.createLinearGradient(0, 64, 0, 0);
      gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.18)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 8, 64);
      const tex = new THREE.CanvasTexture(c);
      const mats: THREE.Matrix4[] = [];
      const tmp3 = new THREE.Object3D();
      for (const b of this.tile.buildings) {
        if (mats.length >= 70 || !b.poly || b.poly.length < 3 || (b.h || 0) < 4) continue;
        const cx = b.poly.reduce((a, q) => a + q[0], 0) / b.poly.length;
        const cy = b.poly.reduce((a, q) => a + q[1], 0) / b.poly.length;
        if (Math.hypot(cx, cy) > 180) continue;
        const i = Math.floor((mats.length * 3) % b.poly.length);
        const a = b.poly[i], d = b.poly[(i + 1) % b.poly.length];
        const ex = d[0] - a[0], ey = d[1] - a[1], el = Math.hypot(ex, ey) || 1;
        if (el < 4) continue;
        const nx = -ey / el, ny = ex / el;
        tmp3.position.set(a[0] + ex * 0.5 + nx * 0.04, 0.7, -(a[1] + ey * 0.5 + ny * 0.04));
        tmp3.rotation.set(0, Math.atan2(nx, -ny), 0);
        tmp3.scale.set(Math.min(el, 6), 1.4, 1);
        tmp3.updateMatrix();
        mats.push(tmp3.matrix.clone());
      }
      if (mats.length) {
        const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide }), mats.length);
        im.name = 'Base AO';
        mats.forEach((m, i) => im.setMatrixAt(i, m));
        im.instanceMatrix.needsUpdate = true;
        im.renderOrder = 3;
        this.scene.add(im);
      }
    }

    // dust motes around the camera: cheap volumetric atmosphere
    const N = 260;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (rand() - 0.5) * 140;
      pos[i * 3 + 1] = 0.5 + rand() * 12;
      pos[i * 3 + 2] = (rand() - 0.5) * 140;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dust = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffedc8, size: 0.09, transparent: true, opacity: 0.32, depthWrite: false, sizeAttenuation: true }));
    dust.name = 'Dust motes';
    this.scene.add(dust);
    this.dust = dust;
  }

  /** shared awnings over the ground-floor bays: one instanced draw call, colour variation per shop */
  private addAwnings() {
    const sp = this.params?.spawn;
    if (!sp) return;
    const mats: THREE.Matrix4[] = [], cols: THREE.Color[] = [];
    const palette = [0x5d2f2c, 0x2f4a3d, 0x2d3f57, 0x6a5134, 0x3c3a38];
    const tmp = new THREE.Object3D();
    for (const b of this.tile.buildings) {
      if (mats.length >= 36 || !b.poly || b.poly.length < 3 || (b.h || 0) < 5) continue;
      const cx = b.poly.reduce((a, q) => a + q[0], 0) / b.poly.length;
      const cy = b.poly.reduce((a, q) => a + q[1], 0) / b.poly.length;
      if (Math.hypot(cx - sp.x, cy - sp.y) > 160) continue;
      const i = Math.floor((mats.length * 5) % b.poly.length);
      const a = b.poly[i], d = b.poly[(i + 1) % b.poly.length];
      const ex = d[0] - a[0], ey = d[1] - a[1], el = Math.hypot(ex, ey) || 1;
      if (el < 4) continue;
      const nx = -ey / el, ny = ex / el;
      tmp.position.set(a[0] + ex * 0.5 + nx * 0.75, 3.35, -(a[1] + ey * 0.5 + ny * 0.75));
      tmp.rotation.set(0, Math.atan2(nx, -ny), 0);
      tmp.scale.set(Math.min(el - 0.5, 4.4), 1, 1);
      tmp.updateMatrix();
      mats.push(tmp.matrix.clone());
      cols.push(new THREE.Color(palette[mats.length % palette.length]));
    }
    if (!mats.length) return;
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.12, 1.2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }), mats.length);
    im.name = 'Awnings';
    mats.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, cols[i]); });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.castShadow = false; im.receiveShadow = true;
    this.scene.add(im);
  }

  /** a handful of real 3D parked cars: body, cabin and wheels, three instanced draws */
  private addCars() {
    const roads = this.tile.roads.filter((r) => !r.bridge && r.pts && r.pts.length >= 2 && (r.w || 0) >= 7);
    if (!roads.length) return;
    const bodies: THREE.Matrix4[] = [], cabins: THREE.Matrix4[] = [], wheels: THREE.Matrix4[] = [], cols: THREE.Color[] = [];
    const palette = [0xd8d5ce, 0x2f3a44, 0x7d2a2a, 0x2f4f6a, 0x8b8477, 0x262626];
    const tmp = new THREE.Object3D(), wm = new THREE.Object3D();
    let seed = 77; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let k = 0; k < 8 && k < roads.length; k++) {
      const rd = roads[Math.floor(rnd() * roads.length)];
      const a = rd.pts[Math.floor(rnd() * (rd.pts.length - 1))], b = rd.pts[Math.floor(rnd() * (rd.pts.length - 1))];
      const ex = b[0] - a[0], ey = b[1] - a[1], el = Math.hypot(ex, ey) || 1;
      const len = Math.min(24, el);
      const t = 0.2 + rnd() * 0.6;
      const x = a[0] + ex * t, y = a[1] + ey * t;
      const yaw = Math.atan2(ex, ey);
      const nx = -ey / el, ny = ex / el;
      const px = x + nx * (rd.w / 2 - 1.4), py = y + ny * (rd.w / 2 - 1.4);
      tmp.position.set(px, 0.52, -py); tmp.rotation.set(0, yaw, 0); tmp.scale.set(1, 1, 1); tmp.updateMatrix(); bodies.push(tmp.matrix.clone());
      tmp.position.set(px, 0.95, -py); tmp.updateMatrix(); cabins.push(tmp.matrix.clone());
      cols.push(new THREE.Color(palette[k % palette.length]));
      for (const [ox, oz] of [[-0.85, 1.25], [0.85, 1.25], [-0.85, -1.25], [0.85, -1.25]]) {
        const wx = px + Math.cos(yaw) * ox + Math.sin(yaw) * oz;
        const wz = -py - Math.sin(yaw) * ox + Math.cos(yaw) * oz;
        wm.position.set(wx, 0.28, wz); wm.rotation.set(0, yaw, Math.PI / 2); wm.updateMatrix(); wheels.push(wm.matrix.clone());
      }
    }
    if (!bodies.length) return;
    const body = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 0.55, 4.0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.35 }), bodies.length);
    body.name = 'Parked cars'; bodies.forEach((m, i) => { body.setMatrixAt(i, m); body.setColorAt(i, cols[i]); }); body.instanceMatrix.needsUpdate = true; if (body.instanceColor) body.instanceColor.needsUpdate = true; this.scene.add(body);
    const cab = new THREE.InstancedMesh(new THREE.BoxGeometry(1.52, 0.45, 2.1), new THREE.MeshPhysicalMaterial({ color: 0x1b252b, roughness: 0.12, metalness: 0.3, envMapIntensity: 1.2 }), cabins.length);
    cabinLoop: for (let i = 0; i < cabins.length; i++) cab.setMatrixAt(i, cabins[i]); cab.instanceMatrix.needsUpdate = true; this.scene.add(cab);
    const wh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.33, 0.33, 0.22, 12), new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.75 }), wheels.length);
    wheels.forEach((m, i) => wh.setMatrixAt(i, m)); wh.instanceMatrix.needsUpdate = true; this.scene.add(wh);
  }

  /** wet/sooty wall decals at street level: one alpha texture, one instanced draw call */
  private addGrimeDecals() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, 256, 256);
    let seed = 99;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 34; i++) {
      const x = rand() * 256, y = rand() * 256, r = 8 + rand() * 34;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(32,30,24,0.30)');
      grd.addColorStop(1, 'rgba(32,30,24,0)');
      g.fillStyle = grd;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 12; i++) {
      g.strokeStyle = 'rgba(24,26,22,' + (0.08 + rand() * 0.12).toFixed(2) + ')';
      g.lineWidth = 2 + rand() * 8;
      g.beginPath();
      const x = rand() * 256;
      g.moveTo(x, 0);
      g.bezierCurveTo(x + 10, 70, x - 12, 160, x + 4, 256);
      g.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
    const mats: THREE.Matrix4[] = [], rustMats: THREE.Matrix4[] = [], mossMats: THREE.Matrix4[] = [];
    const tmp = new THREE.Object3D();
    for (const b of this.tile.buildings) {
      if (mats.length >= 90 || !b.poly || b.poly.length < 3 || (b.h || 0) < 4) continue;
      if (rand() > 0.4) continue;
      const i = Math.floor(rand() * b.poly.length);
      const a = b.poly[i], d = b.poly[(i + 1) % b.poly.length];
      const ex = d[0] - a[0], ey = d[1] - a[1], el = Math.hypot(ex, ey) || 1;
      if (el < 4) continue;
      const nx = -ey / el, ny = ex / el;
      const px = a[0] + ex * 0.5 + nx * 0.06, py = a[1] + ey * 0.5 + ny * 0.06;
      const kind = rand();
      tmp.position.set(px, 1.0 + rand() * 1.8, -py);
      tmp.rotation.set(0, Math.atan2(nx, -ny), 0);
      tmp.scale.set(1.2 + rand() * 2.0, 1.4 + rand() * 2.4, 1);
      tmp.updateMatrix();
      if (kind < 0.18) rustMats.push(tmp.matrix.clone());
      else if (kind < 0.32) mossMats.push(tmp.matrix.clone());
      else mats.push(tmp.matrix.clone());
    }
    if (!mats.length) return;
    const geo = new THREE.PlaneGeometry(1, 1);
    const rustMat = new THREE.MeshBasicMaterial({ map: tex, color: 0x9a5a2a, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
    const mossMat = new THREE.MeshBasicMaterial({ map: tex, color: 0x4e6a3a, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
    const add = (m: THREE.Material, list: THREE.Matrix4[], name: string) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo, m, list.length);
      im.name = name;
      list.forEach((x, i) => im.setMatrixAt(i, x));
      im.instanceMatrix.needsUpdate = true;
      im.renderOrder = 2;
      this.scene.add(im);
    };
    add(mat, mats, 'Wall grime');
    add(rustMat, rustMats, 'Rust stains');
    add(mossMat, mossMats, 'Moss stains');
  }

  /** low-contrast distant blocks beyond the OSM tile: the city reads as layers, not a wall */
  private addDistanceLayers() {
    const N = 90;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0x87939a, roughness: 0.95, metalness: 0.0 });
    const im = new THREE.InstancedMesh(geo, mat, N);
    im.name = 'Distant skyline';
    im.castShadow = false;
    im.receiveShadow = false;
    const tmp = new THREE.Object3D();
    let seed = 2027;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < N; i++) {
      const ang = rand() * Math.PI * 2;
      const rad = 760 + rand() * 720;
      const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
      const w = 18 + rand() * 34, d = 18 + rand() * 34, h = 24 + rand() * 90;
      tmp.position.set(x, h / 2 - 0.5, z);
      tmp.rotation.set(0, rand() * Math.PI, 0);
      tmp.scale.set(w, h, d);
      tmp.updateMatrix();
      im.setMatrixAt(i, tmp.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    this.scene.add(im);
  }

  /** soft sun shafts: a few additive gradient planes in the haze, only in day look */
  private addLightShafts() {
    if (this.lightMode === 'dusk') return;
    const c = document.createElement('canvas');
    c.width = 64; c.height = 512;
    const g = c.getContext('2d')!;
    const grd = g.createLinearGradient(0, 0, 0, 512);
    grd.addColorStop(0, 'rgba(255,238,205,0.55)');
    grd.addColorStop(0.45, 'rgba(255,238,205,0.16)');
    grd.addColorStop(1, 'rgba(255,238,205,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 512);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const group = new THREE.Group();
    group.name = 'Sun shafts';
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(14 + i * 4, 54 + i * 10), mat);
      m.position.set(-52 + i * 26, 34 + i * 3, -18 - i * 7);
      m.rotation.z = -0.28;
      m.rotation.y = 0.35;
      group.add(m);
    }
    this.scene.add(group);
  }

  /**
   * Asset pass: real window modules over the flat GLB facades near the spawn.
   * Each module has a recessed frame, a dark reflective pane and a sill, so windows stop being
   * painted black holes. Three InstancedMeshes for the whole street (3 draw calls).
   */
  private addWindowModules() {
    const sp = this.params?.spawn;
    if (!sp) return;
    const frames: THREE.Matrix4[] = [], panes: THREE.Matrix4[] = [], sills: THREE.Matrix4[] = [];
    const tmp = new THREE.Object3D();
    const inPoly = (poly: number[][], x: number, y: number) => {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    };
    for (const b of this.tile.buildings) {
      if (frames.length >= 420 || !b.poly || b.poly.length < 3 || (b.h || 0) < 8) continue;
      const cx = b.poly.reduce((a, q) => a + q[0], 0) / b.poly.length;
      const cy = b.poly.reduce((a, q) => a + q[1], 0) / b.poly.length;
      if (Math.hypot(cx - sp.x, cy - sp.y) > 170) continue;
      for (let i = 0; i < b.poly.length; i++) {
        const a = b.poly[i], d = b.poly[(i + 1) % b.poly.length];
        const ex = d[0] - a[0], ey = d[1] - a[1], el = Math.hypot(ex, ey) || 1;
        if (el < 8) continue;
        let nx = -ey / el, ny = ex / el;
        const mx = a[0] + ex * 0.5, my = a[1] + ey * 0.5;
        if (inPoly(b.poly, mx + nx * 1.2, my + ny * 1.2)) { nx = -nx; ny = -ny; }
        const yaw = Math.atan2(nx, -ny);
        const cols = Math.min(4, Math.max(2, Math.floor(el / 5)));
        for (const t of Array.from({ length: cols }, (_, k) => (k + 0.5) / cols)) {
          const px = a[0] + ex * t + nx * 0.12, py = a[1] + ey * t + ny * 0.12;
          for (let y = 5.2; y < (b.h || 12) - 1.6; y += 3.1) {
            tmp.position.set(px, y, -py); tmp.rotation.set(0, yaw, 0); tmp.scale.set(1, 1, 1); tmp.updateMatrix();
            frames.push(tmp.matrix.clone());
            tmp.position.set(px + nx * 0.08, y, -(py + ny * 0.08)); tmp.updateMatrix();
            panes.push(tmp.matrix.clone());
            tmp.position.set(px + nx * 0.05, y - 1.03, -(py + ny * 0.05)); tmp.scale.set(1, 1, 1); tmp.updateMatrix();
            sills.push(tmp.matrix.clone());
          }
        }
      }
    }
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], name: string) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      im.name = name;
      list.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = false; im.receiveShadow = true;
      this.scene.add(im);
    };
    add(new THREE.BoxGeometry(1.55, 1.95, 0.12), new THREE.MeshStandardMaterial({ color: 0xb9b4a9, roughness: 0.7 }), frames, 'Window frames');
    add(new THREE.PlaneGeometry(1.28, 1.68), new THREE.MeshPhysicalMaterial({ color: 0x1b2a30, roughness: 0.07, metalness: 0.25, envMapIntensity: 1.4, side: THREE.DoubleSide }), panes, 'Window panes');
    add(new THREE.BoxGeometry(1.75, 0.12, 0.22), new THREE.MeshStandardMaterial({ color: 0xd3cbbd, roughness: 0.75 }), sills, 'Window sills');
  }

  /**
   * Shared station forecourt kit: paving, benches, bollards and planters at every exit.
   * Where the OSM block is empty, a modular 3-storey street wall closes the view so all six
   * stations share the same urban edge language instead of an empty lot.
   */
  private async addExitForecourt() {
    const sp = this.params?.spawn;
    if (!sp) return;
    const w = tileToWorld(sp.x, sp.y);
    const yaw = compassToYaw(sp.heading);
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const rx = -fz, rz = fx;
    let front = false;
    for (const b of this.tile.buildings) {
      if (!b.poly || b.poly.length < 3) continue;
      const cx = b.poly.reduce((a, q) => a + q[0], 0) / b.poly.length;
      const cy = b.poly.reduce((a, q) => a + q[1], 0) / b.poly.length;
      const dx = cx - sp.x, dy = cy - sp.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 46 && (dx * -Math.sin(yaw) + dy * -Math.cos(yaw)) / (dist || 1) > 0.25) { front = true; break; }
    }
    const open = !front;

    // paving apron: kills the empty-lot look and matches DSK's sidewalk
    if (open) {
      const tex = await this.ctx.assets.texture('/assets/textures/surfaces/T_Ground_Plaza.png', { repeat: [14, 14] }).catch(() => null);
      if (tex) {
        const mat = new THREE.MeshStandardMaterial({ map: tex, color: 0xc9c1b2, roughness: 0.86, metalness: 0.02 });
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(42, 34), mat);
        pl.rotation.x = -Math.PI / 2;
        pl.position.set(w.x + fx * 14, 0.13, w.z + fz * 14);
        pl.receiveShadow = true;
        this.scene.add(pl);
      }
    }

    // a modular street wall only where there is no OSM frontage within 26 m
    if (open) {
      const g = new THREE.Group();
      g.position.set(w.x + fx * 31, 0, w.z + fz * 31);
      g.rotation.y = yaw;
      const wall = new THREE.MeshStandardMaterial({ color: 0xcfc8bb, roughness: 0.84 });
      const trim = new THREE.MeshStandardMaterial({ color: 0x8e8b83, roughness: 0.7 });
      const dark = new THREE.MeshStandardMaterial({ color: 0x1c272b, roughness: 0.15, metalness: 0.35 });
      const blue = new THREE.MeshStandardMaterial({ color: 0x2d6b93, roughness: 0.45 });
      const warm = new THREE.MeshBasicMaterial({ color: 0xffe7c0 });
      const addBox = (ww: number, hh: number, dd: number, x: number, y: number, z: number, m: THREE.Material) => {
        const me = new THREE.Mesh(new THREE.BoxGeometry(ww, hh, dd), m); me.position.set(x, y, z); me.castShadow = false; me.receiveShadow = true; g.add(me); return me;
      };
      addBox(26, 12.5, 5.5, 0, 6.25, 0, wall);
      addBox(26.6, 0.35, 5.9, 0, 12.6, 0, trim);
      addBox(26, 3.0, 0.18, 0, 1.5, 2.82, blue);
      for (let i = -2; i <= 2; i++) {
        addBox(0.22, 3.0, 0.24, i * 2.6, 1.5, 2.95, trim);
        addBox(2.2, 2.1, 0.08, i * 2.6, 1.4, 2.94, warm);
      }
      for (let row = 0; row < 3; row++) for (let col = -2; col <= 2; col++) {
        addBox(2.2, 1.55, 0.16, col * 4.2, 4.85 + row * 2.55, 2.84, dark);
        addBox(2.5, 0.12, 0.3, col * 4.2, 4.02 + row * 2.55, 2.8, trim);
        if ((row + col) % 3 === 0) addBox(1.0, 0.65, 0.45, col * 4.2 + 0.55, 3.55 + row * 2.55, 2.7, new THREE.MeshStandardMaterial({ color: 0x939a99, roughness: 0.55 }));
      }
      addBox(10, 0.3, 2.2, 0, 3.3, 3.8, trim);
      this.scene.add(g);
    }

    // shared furniture: two benches, bollards, planters, bin — same language at all stations
    const wood = new THREE.MeshStandardMaterial({ color: 0x7b5d40, roughness: 0.65 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x363d3f, roughness: 0.35, metalness: 0.6 });
    const leaf = new THREE.MeshStandardMaterial({ color: 0x3e643b, roughness: 0.9 });
    const pot = new THREE.MeshStandardMaterial({ color: 0x6d5945, roughness: 0.8 });
    for (const side of [-1, 1]) {
      const bx = w.x + rx * side * 7 + fx * 5.5, bz = w.z + rz * side * 7 + fz * 5.5;
      for (const [dy, dz] of [[0.42, 0], [0.56, 0.35]]) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 0.42), wood);
        slat.position.set(bx, dy, bz + dz); slat.rotation.y = yaw; this.scene.add(slat);
      }
      for (const off of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.5), steel);
        leg.position.set(bx + rx * off, 0.21, bz + rz * off); leg.rotation.y = yaw; this.scene.add(leg);
      }
      const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.55, 12), pot);
      pl.position.set(bx + rx * side * 1.1, 0.28, bz + rz * side * 1.1); this.scene.add(pl);
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), leaf);
      bush.position.set(pl.position.x, 0.9, pl.position.z); this.scene.add(bush);
    }
    for (let i = -1; i <= 1; i++) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.85, 8), steel);
      b.position.set(w.x + rx * i * 2.4 + fx * 11, 0.43, w.z + rz * i * 2.4 + fz * 11); this.scene.add(b);
    }
    if (open) {
      const bark = new THREE.MeshStandardMaterial({ color: 0x51473a, roughness: 0.9 });
      for (const [side, ahead] of [[-1, 7], [1, 9], [-1, 18], [1, 20]]) {
        const tx = w.x + rx * side * 10 + fx * ahead, tz = w.z + rz * side * 10 + fz * ahead;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, 3.2, 7), bark);
        trunk.position.set(tx, 1.6, tz); trunk.castShadow = false; this.scene.add(trunk);
        for (const [ox, oy, oz, r] of [[0, 3.4, 0, 1.15], [-0.7, 3.0, 0.3, 0.85], [0.65, 3.15, -0.2, 0.9]]) {
          const canopy = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leaf);
          canopy.position.set(tx + ox, oy, tz + oz); this.scene.add(canopy);
        }
      }
    }
  }

  /** larger, shadow-casting AC condensers on the blocks around the spawn: the street reference is full of them */
  private addNearACs() {
    const sp = this.params?.spawn;
    if (!sp) return;
    const w = tileToWorld(sp.x, sp.y);
    const mat = new THREE.MeshStandardMaterial({ color: 0x8f9494, roughness: 0.5, metalness: 0.28 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x4b5050, roughness: 0.65, metalness: 0.2 });
    const inPoly = (poly: number[][], x: number, y: number) => {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    };
    let n = 0;
    for (const b of this.tile.buildings) {
      if (n >= 70 || !b.poly || b.poly.length < 3 || (b.h || 0) < 7) continue;
      const cx = b.poly.reduce((a, q) => a + q[0], 0) / b.poly.length;
      const cy = b.poly.reduce((a, q) => a + q[1], 0) / b.poly.length;
      if (Math.hypot(cx - sp.x, cy - sp.y) > 110) continue;
      const i = Math.floor((n * 7 + b.poly.length) % b.poly.length);
      const a = b.poly[i], d = b.poly[(i + 1) % b.poly.length];
      const ex = d[0] - a[0], ey = d[1] - a[1], el = Math.hypot(ex, ey) || 1;
      if (el < 4) continue;
      let nx = -ey / el, ny = ex / el;
      const px = a[0] + ex * 0.5, py = a[1] + ey * 0.5;
      if (inPoly(b.poly, px + nx * 0.9, py + ny * 0.9)) { nx = -nx; ny = -ny; }
      const yaw = Math.atan2(nx, -ny);
      for (let k = 0; k < 3; k++) {
        const y = 4.0 + k * 3.1;
        if (y > (b.h || 8) - 1.5) break;
        const ac = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.7, 0.62), mat);
        ac.position.set(px + nx * 0.55, y, -(py + ny * 0.55));
        ac.rotation.y = yaw;
        ac.castShadow = false; ac.receiveShadow = true;
        this.scene.add(ac);
        const br = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.75), dark);
        br.position.set(px + nx * 0.55, y - 0.38, -(py + ny * 0.55)); br.rotation.y = yaw; this.scene.add(br);
        n++;
      }
    }
  }

  /**
   * The regional river is one giant low-poly OSM polygon (~80 vertices), so three.js' flat-mirror
   * Water.js pass reads as a flat sheet at this scale. Use the same Water.js normal map on a PBR
   * surface instead: blue-green body, scrolling ripples, HDR reflections, no fog wash-out at 2.8 km.
   */
  private async addWater(built: THREE.Object3D) {
    // Far south the Codex district puts big 'housing' slabs over the OSM river; they hide the water.
    const bb = new THREE.Box3();
    this.scene.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh || !/^housing/i.test(o.name)) return;
      bb.setFromObject(o);
      if (bb.max.z > 1200) o.visible = false;
    });
    const old = built.getObjectByName('Regional waterways') as THREE.Mesh | undefined;
    if (!old || !(old.geometry instanceof THREE.BufferGeometry)) return;
    let tex: THREE.Texture;
    try {
      tex = await this.ctx.assets.texture('/assets/textures/water/waternormals.jpg', { srgb: false, wrap: true });
    } catch {
      return;
    }
    const normals = tex.clone();
    normals.wrapS = normals.wrapT = THREE.RepeatWrapping;
    normals.repeat.set(0.035, 0.035);
    normals.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({
      color: this.lightMode === 'dusk' ? 0x1d2a31 : 0x2a678c,
      roughness: 0.18,
      metalness: 0.18,
      normalMap: normals,
      normalScale: new THREE.Vector2(0.85, 0.85),
      envMapIntensity: 1.1,
      side: THREE.DoubleSide,
    });
    mat.fog = false;
    const water = new THREE.Mesh(old.geometry.clone(), mat);
    water.name = 'Regional waterways';
    water.receiveShadow = false;
    water.castShadow = false;
    water.rotation.copy(old.rotation);
    water.position.copy(old.position);
    old.parent?.add(water);
    old.removeFromParent();
    this.water = water;
    this.waterNormals = normals;
  }

  /** 'auto': one shared clear-day rig for every station, so all six streets read as one city. */
  private lookFor(setting: 'auto'|'day'|'dusk'): 'day'|'dusk' {
    return setting === 'auto' ? 'day' : setting;
  }

  private setLighting(mode: 'day'|'dusk', active=true) {
    const {engine}=this.ctx;
    if(mode!==this.lightMode){
      this.sky?.dispose();
      let env:THREE.Texture|null;
      if(mode==='day'){
        // Ambient + warm sun only; the procedural sky is a weak reflection probe (see daySky.ts)
        const sky=new DaySky(engine.preset.shadowMapSize,this.tile.style==='cbd'?.55:1);
        sky.addTo(this.scene,engine.renderer);
        this.sky=sky; env=this.dayHdr ?? sky.envMap;
        this.scene.environmentIntensity=this.dayHdr ? 0.75 : GTA_DAY.env;
      } else {
        const sky=new Sky({...DUSK_SKY,...CITY_DUSK,fogNear:300,fogFar:this.tile.style==='cbd'?4400:1700},engine.preset.shadowMapSize);
        sky.addTo(this.scene,engine.renderer,!this.hdr);
        this.sky=sky; env=this.hdr??sky.envMap;
        this.scene.environmentIntensity=DUSK.env.other;
      }
      this.scene.environment=env;
      if (this.water) (this.water.material as THREE.MeshStandardMaterial).color.setHex(mode==='day'?0x2a678c:0x1d2a31);
      applyCityProfile(this.scene,mode);
      if(env)bindDuskEnv(this.scene,env);
      this.lightMode=mode;
    }
    if(active){engine.setGrade(mode==='day'?GTA_DAY.grade:DUSK.grade);engine.setLook(mode==='day'?GTA_LOOK:DUSK_LOOK);engine.renderer.shadowMap.needsUpdate=true;}
  }

  private addHotspots() {
    const { interactor, nav, ui, api } = this.ctx;
    const st = this.station;
    for (const ip of st.infoPoints) {
      const pos = tileToWorld(ip.x, ip.y);
      const b = new Beacon('info', 2.3);
      b.position.copy(pos);
      this.scene.add(b);
      this.beacons.push(b);
      interactor.add({
        id: ip.id,
        kind: 'info',
        position: pos,
        radius: 5,
        label: () => `${t('read')} · ${L(ip.title)}`,
        onActivate: () => {
          api.track('info_open', { stationKey: st.key, id: ip.id });
          openInfo(ui, { point: ip, station: st });
        },
      });
    }
    for (const c of st.checkinSpots) {
      const pos = tileToWorld(c.x, c.y);
      // inside a landmark the spot is on a raised floor, not on the street plane (item 7)
      pos.y = this.floorAt(c.x, -c.y, 4) ?? 0;
      const b = new Beacon('checkin', 2.6, Math.min(c.radius, 4));
      b.position.copy(pos);
      this.scene.add(b);
      this.beacons.push(b);
      interactor.add({
        id: c.id,
        kind: 'checkin',
        position: pos,
        radius: Math.min(c.radius, 6),
        needsFacing: false,
        label: () => `${t('checkin')} · ${L(c.name)}`,
        onActivate: () => {
          const pp = this.ctx.player.position;
          nav.checkin(st.key, c.id, { x: pp.x, y: -pp.z }).then(() => this.refreshStamps());
        },
      });
    }
    // back into the station at the open exit
    const sp = tileToWorld(this.params.spawn.x, this.params.spawn.y);
    const yaw = compassToYaw(this.params.spawn.heading);
    const door = sp.clone().add(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(2.2));
    const eb = new Beacon('door', 2.2);
    eb.position.copy(door);
    this.scene.add(eb);
    this.beacons.push(eb);
    interactor.add({
      id: 'back-to-station',
      kind: 'door',
      position: door,
      radius: 3.2,
      label: () => `${t('backToStation')} · ${L(st.name)}`,
      onActivate: () => nav.enterStation(st.key),
    });
  }

  /**
   * City NPCs from content (scene 'city'): a full low-poly figure on the landmark floor, a speech
   * bubble, and a talk hotspot. Chen Hall uses this for its guide and tourists (item 7).
   */
  private async addNpcs() {
    const { api, interactor, ui } = this.ctx;
    const defs: NpcDef[] = (await api.npcs(this.station.key)).filter((d) => d.scene === 'city');
    if (!defs.length) return;
    const com = await api.commerce();
    for (const d of defs) {
      const pos = tileToWorld(d.x, d.y);
      pos.y = this.floorAt(d.x, -d.y, 4) ?? 0;
      const fig = new NpcFigure(d);
      fig.position.copy(pos);
      fig.rotation.y = compassToYaw(d.heading);
      this.scene.add(fig);
      this.npcs.push(fig);
      this.collision.addBox(pos.x, pos.z, 0.55, 0.55);
      const shop = d.shopId ? this.station.shops.find((s) => s.id === d.shopId) : undefined;
      const sctx: ShopCtx | null = shop ? { api, station: this.station, shop, disclosure: com.disclosure, rates: com.currencyRates } : null;
      interactor.add({
        id: 'npc-' + d.id,
        kind: 'talk',
        position: pos,
        radius: 3.0,
        label: () => t('talk') + ' · ' + L(d.name),
        onActivate: () => {
          if (!d.dialog) return;
          openDialog(ui, d, (a) => {
            if (a === 'open_shop' && sctx) openShop(ui, sctx);
            else if (a === 'open_passport') this.ctx.nav.openPassport();
          });
        },
      });
    }
  }

  /** Shop door: signboard + awning on the building face, beacon, interaction to enter. */
  private async addShopFronts() {
    const { interactor, nav } = this.ctx;
    const st = this.station;
    for (const s of st.shops) {
      const pos = tileToWorld(s.x, s.y);
      const yaw = compassToYaw(s.heading);
      const front = new THREE.Group();
      front.position.copy(pos);
      front.rotation.y = yaw;
      const tex = textBoard(
        [
          { text: s.name.zh, size: 92, color: '#2a2826', weight: 700, font: `'Songti SC','STSong','Noto Serif SC','SimSun',serif` },
          { text: s.name.en, size: 40, color: '#5b544b', weight: 500 },
        ],
        1024,
        300,
        '#e9e3d6',
      );
      if (s.kind === 'mall') {
        // a mall portal: stone piers and header, glass doors, a canopy and a large sign
        const stone = new THREE.MeshStandardMaterial({ color: 0xd9d0c1, roughness: 0.8 });
        const glass = new THREE.MeshStandardMaterial({ color: 0x9fc6cf, roughness: 0.1, metalness: 0.15, transparent: true, opacity: 0.4 });
        const dark = new THREE.MeshStandardMaterial({ color: 0x3a3a38, roughness: 0.6 });
        for (const sx of [-1, 1]) {
          const pier = new THREE.Mesh(new THREE.BoxGeometry(0.55, 4.8, 0.6), stone);
          pier.position.set(sx * 4.4, 2.4, 0);
          pier.castShadow = true;
          front.add(pier);
        }
        const header = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.8, 0.6), stone);
        header.position.set(0, 4.8, 0);
        header.castShadow = true;
        front.add(header);
        const doors = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.0), glass);
        doors.position.set(0, 1.5, -0.12);
        doors.rotation.y = Math.PI;
        front.add(doors);
        for (const sx of [-0.9, 0.9]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 3.0, 0.06), dark);
          rail.position.set(sx, 1.5, -0.16);
          front.add(rail);
        }
        const canopy = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.14, 2.6), dark);
        canopy.position.set(0, 4.1, -1.3);
        canopy.castShadow = true;
        front.add(canopy);
        const signTex = textBoard(
          [
            { text: s.name.zh, size: 96, color: '#f4ead2', weight: 700 },
            { text: s.name.en, size: 44, color: '#d9c7a0' },
          ],
          1024,
          256,
          '#2b2a28',
        );
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 0.92), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.25 }));
        sign.position.set(0, 3.62, -1.35);
        sign.rotation.y = Math.PI;
        front.add(sign);
        for (const sx of [-3.2, 3.2]) {
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffcf8a, emissiveIntensity: 0.8 }));
          lamp.position.set(sx, 3.3, -0.5);
          front.add(lamp);
        }
      } else if (s.kind === 'temple') {
        const gate = this.templeGate?.clone(true);
        if (gate) {
          gate.rotation.y = Math.PI;
          gate.scale.setScalar(0.9);
          gate.position.z = 4.7; // front eave lands just outside the portal, not over the camera
          gate.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
          front.add(gate);
          const tex = textBoard([{ text: '光孝寺', size: 160, color: '#f4d789', weight: 700, font: "'KaiTi','STKaiti','SimSun',serif" }, { text: 'GUANGXIAO TEMPLE', size: 28, color: '#d9c28a' }], 768, 220, '#1b0f0d');
          const pl = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 0.9), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42 }));
          pl.position.set(0, 4.55, -0.6); pl.rotation.y = Math.PI; front.add(pl);
        } else {
          const red = new THREE.MeshStandardMaterial({ color: 0x6b2b24, roughness: 0.62 });
          for (const sx of [-3.2, 3.2]) { const pier = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.4, 0.6), red); pier.position.set(sx, 2.2, 0); front.add(pier); }
          const beam = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.5, 0.55), red); beam.position.set(0, 4.4, 0); front.add(beam);
        }
      } else {
        const tex = textBoard(
          [
            { text: s.name.zh, size: 92, color: '#2a2826', weight: 700 },
            { text: s.name.en, size: 40, color: '#5b544b', weight: 500 },
          ],
          1024,
          300,
          '#e9e3d6',
        );
        const wallColor = s.facade === 'brick' ? 0x8f5948 : 0x8d9188;
        const shopWall = new THREE.Mesh(new THREE.BoxGeometry(4.5, 3.3, 0.24), new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.85 }));
        shopWall.position.set(0, 1.65, 0.08); shopWall.castShadow = true; shopWall.receiveShadow = true; front.add(shopWall);
        const frame = new THREE.MeshStandardMaterial({ color: 0x2b2a27, roughness: 0.5, metalness: 0.25 });
        const glass = new THREE.MeshStandardMaterial({ color: 0xb9dde3, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.32, envMapIntensity: 1.3 });
        const pane = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.9, 0.04), glass); pane.position.set(-1.15, 1.9, -0.08); front.add(pane);
        const pane2 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.9, 0.04), glass); pane2.position.set(1.25, 1.9, -0.08); front.add(pane2);
        const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 2.35, 0.16), frame); doorFrame.position.set(0, 1.18, -0.03); front.add(doorFrame);
        const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(1.55, 2.18, 0.06), glass); doorMesh.position.set(0, 1.18, -0.13); front.add(doorMesh);
        for (const x of [-0.78, 0.78]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.4, 0.08), frame); post.position.set(x, 1.2, -0.15); front.add(post); }
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.3, 8), new THREE.MeshStandardMaterial({ color: 0xc7a469, metalness: 0.75, roughness: 0.3 })); handle.position.set(-0.62, 1.15, -0.18); front.add(handle);
        const threshold = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.1, 0.5), new THREE.MeshStandardMaterial({ color: 0x9b9488, roughness: 0.8 })); threshold.position.set(0, 0.05, -0.1); front.add(threshold);
        const board = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.05), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.12 }));
        board.position.set(0, 3.25, -0.16); board.rotation.y = Math.PI; front.add(board);
        const awning = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.08, 1.1), new THREE.MeshStandardMaterial({ color: s.facade === 'brick' ? 0x7a4a3c : 0x4f5a55, roughness: 0.8 }));
        awning.position.set(0, 2.7, -0.55); awning.rotation.x = -0.18; awning.castShadow = true; front.add(awning);
      }
      this.scene.add(front);
      const hot = pos.clone().add(new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(1.4));
      const b = new Beacon('shop', 3.9);
      b.position.copy(pos);
      this.scene.add(b);
      this.beacons.push(b);
      interactor.add({
        id: s.id,
        kind: 'shop',
        position: hot,
        radius: 3.2,
        label: () => `${t('enterShop')} · ${L(s.name)}`,
        onActivate: () => nav.shop({ station: st.key, shopId: s.id, exitRef: this.params.exitRef, spawn: this.params.spawn }),
      });
    }
  }

  // ------------------------------------------------------------------ guidance (item 5)
  /** Route grid covering the exit and every place the guide can point to (50 cm cells, 40 m margin). */
  private buildGrid() {
    const pts = [
      this.params.spawn,
      ...this.station.checkinSpots,
      ...this.station.infoPoints,
      ...this.station.shops,
    ].map((p) => tileToWorld(p.x, p.y));
    const m = 40, lim = this.tile.half - 4;
    const xs = pts.map((p) => p.x), zs = pts.map((p) => p.z);
    const x0 = Math.max(-lim, Math.min(...xs) - m), x1 = Math.min(lim, Math.max(...xs) + m);
    const z0 = Math.max(-lim, Math.min(...zs) - m), z1 = Math.min(lim, Math.max(...zs) + m);
    return new NavGrid(this.collision, x0, z0, x1, z1, 0.5);
  }

  /** check-in spots not yet stamped first (nearest first), then the info points and shops, then the way back */
  private cityGoals(): GuideGoal[] {
    const st = this.station;
    const tr = (zh: string, en: string) => (i18n.lang === 'zh' ? zh : en);
    const key = () => (this.ctx.input.isTouch ? t('tap') : t('pressE'));
    const sp = tileToWorld(this.params.spawn.x, this.params.spawn.y);
    const far = (p: { x: number; y: number }) => tileToWorld(p.x, p.y).distanceTo(sp);
    const at = (p: { x: number; y: number }) => () => {
      const w = tileToWorld(p.x, p.y);
      return { x: w.x, z: w.z };
    };
    const checkins: GuideGoal[] = [...st.checkinSpots]
      .sort((a, b) => Number(this.stamped.has(a.id)) - Number(this.stamped.has(b.id)) || far(a) - far(b))
      .map((c) => ({
        id: 'checkin-' + c.id,
        text: () => (this.stamped.has(c.id) ? tr(`已打卡 ✓ ${L(c.name)}`, `Stamped ✓ ${L(c.name)}`) : tr(`打卡：前往 ${L(c.name)}`, `Check in: head to ${L(c.name)}`)),
        at: at(c),
        near: Math.min(c.radius, 6),
        arrived: () => (this.stamped.has(c.id) ? tr(`已打卡 ✓ ${L(c.name)}`, `Stamped ✓ ${L(c.name)}`) : `${key()} ${t('checkin')} · ${L(c.name)}`),
      }));
    const infos: GuideGoal[] = st.infoPoints.map((ip) => ({
      id: 'info-' + ip.id,
      text: () => tr(`了解：${L(ip.title)}`, `Read: ${L(ip.title)}`),
      at: at(ip),
      near: 4,
      arrived: () => `${key()} ${t('read')} · ${L(ip.title)}`,
    }));
    const shops: GuideGoal[] = st.shops.map((s) => {
      const meal = s.kind === 'restaurant';
      return {
        id: 'shop-' + s.id,
        text: () => (meal ? tr(`品尝：${L(s.name)}`, `Eat: ${L(s.name)}`) : tr(`逛逛：${L(s.name)}`, `Browse: ${L(s.name)}`)),
        at: () => {
          // the doorstep in front of the facade
          const w = tileToWorld(s.x, s.y), yaw = compassToYaw(s.heading);
          return { x: w.x - Math.sin(yaw) * 1.6, z: w.z - Math.cos(yaw) * 1.6 };
        },
        near: 2.5,
        arrived: () => `${key()} ${t('enterShop')} · ${L(s.name)}`,
      };
    });
    const back: GuideGoal = {
      id: 'back',
      text: () => tr(`返回车站：${this.params.exitRef} 出口`, `Back to the station: exit ${this.params.exitRef}`),
      at: () => {
        const p = tileToWorld(this.params.spawn.x, this.params.spawn.y), yaw = compassToYaw(this.params.spawn.heading);
        return { x: p.x + Math.sin(yaw) * 2.2, z: p.z + Math.cos(yaw) * 2.2 };
      },
      near: 2.6,
      arrived: () => `${key()} ${t('backToStation')}`,
    };
    return [...checkins, ...infos, ...shops, back];
  }

  /** an unstamped check-in spot if there is one, else back to the station */
  private firstGoal() {
    const open = this.station.checkinSpots.find((c) => !this.stamped.has(c.id));
    return open ? 'checkin-' + open.id : this.station.checkinSpots.length ? 'back' : undefined;
  }

  private async refreshStamps() {
    const keys = this.ctx.line.stations.filter((s) => s.explorable).map((s) => s.key);
    const pass = await this.ctx.api.passport(keys).catch(() => null);
    if (!pass || !this.guide) return;
    const before = this.stamped.size;
    this.stamped = new Set(pass.stamps.filter((s) => s.stationKey === this.station.key).map((s) => s.spotId));
    if (this.stamped.size === before) return;
    const cur = this.guide.goal?.id ?? '';
    this.guide.setGoals(this.cityGoals());
    // just stamped the one on screen: move on to the next spot, or back to the station
    if (cur.startsWith('checkin-') && this.stamped.has(cur.slice(8))) this.guide.select(this.firstGoal() ?? 'back');
  }

  private boundary(h: number) {
    const c = this.collision;
    c.addSegment(-h, -h, h, -h);
    c.addSegment(h, -h, h, h);
    c.addSegment(h, h, -h, h);
    c.addSegment(-h, h, -h, -h);
  }

  enter() {
    const { player, ui, engine } = this.ctx;
    this.cameraClip=[engine.camera.near,engine.camera.far];
    engine.camera.near=.12;
    engine.camera.far=this.tile.style==='cbd'?6800:3600;
    engine.camera.updateProjectionMatrix();
    player.collision = this.collision;
    player.bounds = null;
    player.opts.eyeHeight = 1.6;
    // stand on raised floors inside landmarks (steps up to 0.45 m at a time), the street elsewhere
    let footY = 0;
    player.heightAt = (x, z) => (footY = this.floorAt(x, z, footY) ?? 0);
    const r = this.params.returnTo ?? this.params.spawn;
    const w = tileToWorld(r.x, r.y);
    player.teleport(w.x, w.z, compassToYaw(r.heading), -0.02);
    if (this.station.key === 'CJC') {
      const lm = this.station.landmarks.find((l) => l.id === 'CJC-L1') ?? this.station.landmarks[0];
      if (lm) {
        const target = tileToWorld(lm.x, lm.y);
        const pin = new Beacon('info', 4.0, 16);
        pin.position.set(target.x, 13, target.z);
        this.scene.add(pin); this.beacons.push(pin);
        const d = Math.round(Math.hypot(target.x - player.position.x, target.z - player.position.z));
        ui.toast('陈家祠在站外 ' + d + ' m；E 进入 CJC 连续世界试点', 'info', 7000);
      }
      const yaw = compassToYaw(r.heading);
      const bx = w.x + Math.sin(yaw) * 6.2, bz = w.z + Math.cos(yaw) * 6.2;
      this.ctx.interactor.add({
        id: 'world-pilot-entry', kind: 'door', position: new THREE.Vector3(bx, 0, bz), radius: 3.0,
        label: () => '进入 CJC 连续世界试点',
        onActivate: () => { this.ctx.nav.world('CJC', 'street'); },
      });
    }
    if (this.station.key === 'XL') {
      const yaw = compassToYaw(r.heading);
      const bx = w.x + Math.sin(yaw) * 6.2, bz = w.z + Math.cos(yaw) * 6.2;
      this.ctx.interactor.add({
        id: 'xlworld-entry', kind: 'door', position: new THREE.Vector3(bx, 0, bz), radius: 3.0,
        label: () => '进入 西塱站 连续世界',
        onActivate: () => { this.ctx.nav.xlworld('XL', 'street'); },
      });
      ui.toast('西塱站外：E 进入连续世界试点（花乡终点站）', 'info', 7000);
    }
    ui.showHud(true, 'walk');
    ui.setLocation(this.station.name, { zh: `${this.params.exitRef} 出口 · 街区`, en: `Exit ${this.params.exitRef} · Street` });
    this.ctx.engine.setCityPost(true);
    this.setLighting(this.lookFor(this.ctx.store.settings.cityLook));
    this.offLighting=this.ctx.store.on('settings',s=>{const mode=this.lookFor(s.cityLook);if(mode!==this.lightMode)this.setLighting(mode);});
    engine.renderer.shadowMap.needsUpdate = true;
    this.minimap = new Minimap(this.tile, this.station, ui.root);
    this.guide = new Guide({
      ui,
      scene: this.scene,
      player,
      input: this.ctx.input,
      grid: this.grid,
      floorY: (x, z, prev) => this.floorAt(x, z, prev) ?? 0,
      arrows: { size: 1.3, step: 4, count: 24 },
    });
    this.guide.setGoals(this.cityGoals(), this.firstGoal());
    this.refreshStamps();
  }

  update(dt: number, time: number) {
    const { player, engine } = this.ctx;
    player.update(dt);
    const near=engine.camera.position.y>24?2.5:.22;
    if(engine.camera.near!==near){engine.camera.near=near;engine.camera.updateProjectionMatrix();}
    this.sky.follow(player.position);
    this.cullFurniture?.(engine.camera.position);
    this.props?.update(dt);
    tickWater(time);
    if (this.waterNormals) {
      this.waterNormals.offset.x += dt * 0.012;
      this.waterNormals.offset.y += dt * 0.006;
    }
    if (this.dust) {
      this.dust.position.x = player.position.x;
      this.dust.position.z = player.position.z;
      this.dust.rotation.y += dt * 0.01;
    }
    const cam = engine.camera.position;
    for (const b of this.beacons) b.update(time, cam);
    for (const n of this.npcs) n.update(time, n.position.distanceTo(player.position) < 5 ? player.position : undefined);
    this.minimap?.update(player.position.x, -player.position.z, yawToCompass(player.yaw), performance.now());
    this.guide?.update(dt);
  }

  leave() {
    this.ctx.engine.setCityPost(false);
    this.offLighting?.();
    const camera=this.ctx.engine.camera;
    [camera.near,camera.far]=this.cameraClip;
    camera.updateProjectionMatrix();
    this.ctx.engine.setLook(DEFAULT_LOOK);
    this.ctx.player.collision = null;
    this.ctx.player.heightAt = () => 0;
    this.minimap?.dispose();
    this.minimap = null;
    for (const n of this.npcs) n.dispose();
    this.npcs = [];
    this.guide?.dispose();
    this.guide = null;
  }

  dispose() {
    for (const b of this.beacons) b.dispose();
    this.sky?.dispose();
    this.scene.traverse(o=>{ if(o instanceof THREE.InstancedMesh) o.dispose(); });
    disposeObject(this.scene);
    this.scene.clear();
  }
}

export default (ctx: SceneContext) => new CityScene(ctx);
