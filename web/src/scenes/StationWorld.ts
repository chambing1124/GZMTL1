import { districtTower, infillShops, prepareDistrict, bakeDistrictLight } from '../world/districtFacade';
import { createWetPlatform } from '../world/wetPlatform';
import { finishMetroInterior } from '../world/metroInterior';
import { addStudies } from '../world/landmarkStudies';
import { buildPlatformShell } from '../world/platformShell';
import * as THREE from 'three';
import { swallow } from '../core/log';
import type { GameScene, SceneContext, SceneParams, ProgressFn } from './types';
import { CollisionWorld, type Seg, type Disc } from '../core/Collision';
import { CrowdAnimationSystem, syncWalkMotion } from '../systems/CrowdAnimationSystem';
import { disposeObject } from '../core/Assets';
import { dedupeMaterials, bakeStatic } from '../core/bake';
import { floorRegion } from '../core/renderBudget';
import { Sky, CLEAR_DAY, DUSK_SKY, sunDirection } from '../world/sky';
import { LIGHT, applyStyle } from '../world/style';
import { setGroupVisible } from '../core/visibility';
import { DEFAULT_LOOK } from '../core/Engine';
import { dressHall } from '../world/hallDressing';
import { Character, outfitFor } from '../world/character';
import { textBoard } from '../world/markers';
import { L } from '../core/i18n';
import { Guide, NavGrid } from '../world/guide';
import { STATION_PACKS, buildStationBlock, type FacadeMaps } from '../world/modularKit';
import { buildMetroEntrance, finishEntrance } from '../world/metroEntrance';
import { announce } from '../world/announce';
import { registerWalls } from '../world/wallColliders';
import { GX_DOOR_L, GX_DOOR_R } from '../world/gxDoors';
import { addStreetTrees, addParkedCars, addCrosswalk, addManholes, addLampPosts, addMovingCars, addTrafficLights, addStreetDressing } from '../world/streetProps';
import { CityScene } from './CityScene';
import { ConcourseScene } from './ConcourseScene';
import { RideScene } from './RideScene';
import { Interactor } from '../core/Interactor';
import { StationService } from './stationService';
import { takeCar } from './carCarry';
import { makeChenjiaci } from '../world/cartoonLandmarks';
import { makeVilla, makeMartyrsGate, makeTianhuan, makeGuangxiao, makeXilangSteel } from '../world/stationLandmarks';
import { openInfo } from '../ui/panels/info';
import { openShop } from '../ui/panels/shop';
import { openMenu } from '../ui/panels/menu';
import type { Shop, Station } from '../api/types';

/** 让出一帧给浏览器（预载分帧用）：把一次长任务切成多段，避免掉帧 */
const yieldFrame = () => new Promise<void>((r) => setTimeout(r, 0));
import { LANDMARKS, STREET_PROFILES } from './stations/registry';
import { cjcGround, cjcSample, buildChenjiaciPlaza, type CjcHost } from './stations/cjc';
import { buildXilangPlaza, type XlHost } from './stations/xl';
import { buildDongshanVillas, YL_LINES, type DskHost, type YanglouState } from './stations/dsk';
import { buildTianhePlaza, type TyxlHost } from './stations/tyxl';
import { buildStreetSurface, buildSkyline, buildStreetFurniture, type StreetHost, type StreetState } from './streetSurface';



/** CJC StationWorld: real OSM city + one ground-level station hall in the same Scene. */
export default class StationWorld implements GameScene<'stationworld'> {
  private station = 'CJC';
  private deckY = -8.6;
  private groundStation = false;
  /** 场景固定灯光（到站时压暗，让车厢内观感贴近行驶中；下车恢复） */
  private stationLights: Array<{ l: THREE.Light; i: number }> = [];
  /** 到站后先保持车内观感，下车再恢复站台 look */
  private trainLook = false;
  private wetHall: ReturnType<typeof createWetPlatform> | null = null;
  private wetPlatform: ReturnType<typeof createWetPlatform> | null = null;
  private readonly surfaceFills = new Map<THREE.Light, number>();
  private stationKey: THREE.DirectionalLight | null = null;
  private exposure = 1;
  private readonly exteriorFog = new THREE.Color();
  private readonly undergroundFog = new THREE.Color(0x5e6164);
  private exteriorBlend = 0;
  private streetSky!: Sky;
  private stationParams!: SceneParams['stationworld'];
  private stationName = { zh: '陈家祠站', en: 'Chen Clan Academy' };
  readonly id = 'stationworld' as const;
  readonly scene = new THREE.Scene();
  collision = new CollisionWorld(8);
  state: 'loading' | 'ready' | 'failed' | 'used' | 'discarded' = 'loading';
  readonly ctx!: SceneContext;
  private city!: CityScene;
  /** 街上的行人（XL 广场会往里加） */
  people: Character[] = [];
  /** 东山口两栋洋楼的尺寸与楼层（由 stations/dsk.ts 经 setYanglou 写入） */
  private yanglouA?: YanglouState;
  private yanglouB?: YanglouState;
  private flaps: { pivot: THREE.Group; dir: number }[] = [];
  private fallbackGateUntil = 0;
  private cjcDoors: { pivot: THREE.Group; dir: number }[] = [];
  private cjcGate = new THREE.Vector3();
  private cjcSite = new THREE.Vector2();
  private cjcPlane = 0;
  private cjcDoorZ = 0;
  private cjcDoorSegs: Seg[] = [];
  private cjcSideHalls: { leaves: THREE.Group[]; segs: Seg[]; x: number; z: number; face: number }[] = [];
  private cjcMeshes: THREE.Mesh[] = [];
  private cjcCache = new Map<number, number>();
  private cjcRay = new THREE.Raycaster();
  private prevWalk = 1.6; private prevRun = 3.2; private prevEye = 1.6;
  private origin = new THREE.Vector3();
  private zone = 'station';
  /** 所有程序化小方块都挂到这里，最后统一合批（减少 draw call） */
  private staticRoot: THREE.Group | null = null;
  /** 合批结果按楼层分组，用于地下/地上互相剔除 */
  private cullSplit: { above: THREE.Object3D[]; below: THREE.Object3D[] } | null = null;
  private staticUnitBox: THREE.BoxGeometry | null = null;
  /** 扶梯载人状态（由 update 驱动，离开场景即失效） */
  private ride: { from: THREE.Vector3; to: THREE.Vector3; t: number; down: boolean } | null = null;
  private landmarkAt: THREE.Vector3 | null = null;
  private landmarkSpec: { name: string; info: string } | null = null;
  private stData: Station | null = null;
  private stallProps = new Map<string, THREE.Object3D[]>();
  private kitRoot: THREE.Object3D | null = null;
  private concourse: ConcourseScene | null = null;
  private entranceProbe?:THREE.WebGLRenderTarget;
  private readonly hallSteps=new THREE.Group();
  private hallVisible: boolean | undefined;
  private concourseGroup: THREE.Group | null = null;
  private escalatorMaps: THREE.Texture[] = [];
  private carTemplate: THREE.Object3D | null = null;
  private screenDoors: { obj: THREE.Object3D; base: number; slide: number; dir: number }[] = [];
  private escalatorDir = 1;
  private handrailMarkers: THREE.Mesh[] = [];

  private traffic: Array<{ g: THREE.Group; dir: number; speed: number; min: number; max: number; turn: number; v: number }> = [];
  /** 头顶净空缓存：key = 2m 网格；向上打射线找天花板 */
  private ceilCache = new Map<string, number | null>();
  private ceilRay = new THREE.Raycaster();
  private ceilingAt(x: number, z: number, y: number): number | undefined {
    const gx = Math.round(x / 2), gz = Math.round(z / 2);
    if (this.services.some(s => s.occupied)) return this.deckY + 2.12;
    const key = gx + ',' + gz + ',' + Math.floor(y);
    let hit = this.ceilCache.get(key);
    if (hit === undefined) {
      // 只对普通网格打射线：SkinnedMesh / InstancedMesh / 点线在 raycast 里有额外矩阵依赖，
      // 天花板只需要楼板与顶棚，没必要冒这个风险
      const targets: THREE.Object3D[] = [];
      this.scene.traverseVisible((o) => {
        const m = o as THREE.Mesh & { isSkinnedMesh?: boolean; isInstancedMesh?: boolean; isPoints?: boolean; isLine?: boolean };
        if (!m.isMesh || !m.geometry || m.isSkinnedMesh || m.isInstancedMesh || m.isPoints || m.isLine) return;
        targets.push(m);
      });
      this.ceilRay.set(new THREE.Vector3(gx * 2, y + 1.2, gz * 2), new THREE.Vector3(0, 1, 0));
      this.ceilRay.far = 8;
      let dist = -1;
      try {
        const res = this.ceilRay.intersectObjects(targets, false);
        if (res.length && res[0].distance < 8) dist = res[0].distance;
      } catch (e) { swallow('station.ceiling', e); }
      hit = dist >= 0 ? (y + 1.2 + dist) : null;
      this.ceilCache.set(key, hit);
    }
    if (hit === null) return undefined;
    return hit;
  }

  private readonly crowdAnimation = new CrowdAnimationSystem();
  private streetWalkers: { c: Character; speed: number; points: THREE.Vector3[]; idx: number; wait: number; cross: boolean; queue: THREE.Vector3; crossIdx: number }[] = [];
  private streetExitX = 0;
  private facadeMaps: FacadeMaps = {};
  private signals: Array<{ red: THREE.MeshStandardMaterial; green: THREE.MeshStandardMaterial; offset: number }> = [];
  private crossings: number[] = [];
  /** 远景轮廓楼：只在远处可见，玩家靠近后隐藏，交给细节楼 */
  private farLod: Array<{ m: THREE.Mesh; x: number }> = [];
  private signalT = 0;
  private signalPhase: 'green' | 'yellow' | 'red' = 'green';
  private streetMaps: { roadMap?: THREE.Texture; roadNormal?: THREE.Texture; roadRough?: THREE.Texture; walkMap?: THREE.Texture; facadeMap?: THREE.Texture; facadeRough?: THREE.Texture } = {};
  /** 街面地铁口（雨棚）位置：出站落点与回站交互都用它 */
  private metroAt: THREE.Vector3 | null = null;
  /** 站前自建骑楼占地：用来隐藏与之重叠的城市 OSM 建筑（整栋隐藏，避免楼身没了只剩屋脊） */
  private blockBoxes: THREE.Box3[] = [];
  /** 站厅层标高（方案 A：站厅整体下沉到地面以下，顶板 -0.4） */
  private readonly hallY = -5.0;
  /** 本段行程的目标站名（报站/PIS 用） */
  private journeyDestName = '';
  /** 车厢内 PIS 屏（发车/到站时改字） */
  /** 车窗景滚动贴图（M3） */
  private journeyScroll: THREE.Texture | null = null;
  /** 地铁口朝向：+1 表示口朝 +z（北侧），-1 朝 -z */
  private metroFacing = 1;
  private exitRef = '';
  private exitAt: THREE.Vector3 | null = null;
  private lastHallExit: THREE.Vector3 | null = null;
  private streetGrid!: NavGrid;
  private enterStreet() {
    this.lastHallExit = this.exitAt;
    if (this.exitRef) void this.ctx.api.exit(this.station, this.exitRef).catch(e => swallow('station.visit', e));
    const p = this.ctx.player;
    // 出站：直接落在街面地铁口外侧（没有地铁口时退回原逻辑）
    if (this.metroAt) {
      const out = this.metroAt;
      p.teleport(out.x, out.z + this.metroFacing * 14.5, this.metroFacing > 0 ? 0 : Math.PI);
    } else {
      p.teleport(this.origin.x + 74, this.origin.z, -Math.PI / 2);
    }
    p.position.y = 0.18;
    console.warn('[exit] station=', this.station, 'pos=', p.position.x.toFixed(0), p.position.z.toFixed(0));
    this.zone = 'street'; this.ctx.store.setLocation({ scene: 'city', station: this.station }); this.setZone();
  }
  private returnToHall() {
    const at = this.lastHallExit ?? this.exitAt ?? new THREE.Vector3(this.origin.x + 56, this.hallY, this.origin.z);
    this.lastHallExit = at;
    this.ctx.player.teleport(at.x, at.z, Math.PI / 2);
    this.ctx.player.position.y = this.hallY;
    console.warn('[enter] station=', this.station);
    this.zone = 'station'; this.ctx.store.setLocation({ scene: 'platform', station: this.station }); this.setZone();
  }
  private readonly boards: { face: number; texture: THREE.CanvasTexture; panels: THREE.Mesh[] }[] = [];
  private handrailTex: THREE.Texture | null = null;
  private guide: Guide | null = null;
  private lastBoardSec = -1;

  private readonly services: StationService[] = [];
  /** 同场景行驶：列车沿世界 X 轴在两站之间行走，全程不切场景（?journey=1 开启，M1 原型） */
  private journeyMode = false;
  private destHall: THREE.Group | null = null;
  private destHallBox: { minX: number; maxX: number; minZ: number; maxZ: number } | null = null;
  private journey: { car: THREE.Group; svc: StationService; dir: 1 | -1; x0: number; x1: number; v: number; done: boolean; lx: number; lz: number } | null = null;
  private readonly activeInteractor: Interactor;
  constructor(ctx: SceneContext) {
    this.activeInteractor = ctx.interactor;
    this.ctx = { ...ctx, interactor: new Interactor() };
  }

  async load(_p: SceneParams['stationworld'], progress: ProgressFn) {
    this.station = _p.station || 'CJC'; this.stationParams = _p;
    this.journeyMode = /[?&]journey=1/.test(location.search);
    const raw = await fetch('/content/stations/' + this.station + '.json').then((r) => r.json());
    this.stationName = { zh: raw.name?.zh || this.station, en: raw.name?.en || this.station };
    // 地面站（西塱）：站厅 0.15、不建下行楼梯、站台用 SM_platform_xl
    // 地面站判定：XL 的 level 为 ground。但 StationWorld 里 groundStation 的分支（站厅 0.15、
    // 跳过下行楼梯井）是按"站台与街面同层"的老设计写的，本站所有站台都在 deckY(-8.6)，
    // 一开就会出现站台破洞/坠落（实测），因此先保持关闭，等重建地面站厅后再启用。
    this.groundStation = false;

    const ex = raw.exits.find((e: any) => e.scene && e.status === 'open' && e.spawn) ?? raw.exits[0];
    const dusk = this.ctx.store.settings.cityLook === 'dusk';
    const shadedStreet = this.station === 'XMK' || this.station === 'LSLY';
    this.streetSky = new Sky({
      ...(dusk ? DUSK_SKY : CLEAR_DAY),
      sunDir: sunDirection(shadedStreet ? 144 : this.station === 'TYXL' ? 19 : this.station==='DSK' ? 62 : this.station==='CJC'?33:48, dusk ? 25 : this.station === 'TYXL' ? 37 : 32),
      sunColor: dusk ? 0xffce98 : 0xffebd2, sunIntensity: LIGHT.sunIntensity,
      hemiSky: 0xc8dffe, hemiGround: 0xa09385, hemiIntensity: LIGHT.hemiIntensity * (shadedStreet ? .94 : .99),
      clouds: 0.62, envIntensity: 0.56,
      zenith: dusk ? DUSK_SKY.zenith : 0x6596c5,
      horizon: dusk ? DUSK_SKY.horizon : 0xc0d0e0,
    }, this.ctx.engine.preset.shadowMapSize);
    this.city = new CityScene({ ...this.ctx, interactor: new Interactor() }, this.streetSky);
    await this.city.load({ station: this.station, exitRef: ex.ref, spawn: ex.spawn }, (f) => progress(f * 0.75));
    // flatten the OSM city into this one Scene (no nested city scene at runtime)
    this.scene.background = this.city.scene.background;
    this.exteriorFog.set(this.streetSky.opts.horizon);
    this.scene.fog = new THREE.FogExp2(this.exteriorFog, 0.0046);
    this.scene.environment = this.city.scene.environment;
    this.scene.environmentIntensity = this.streetSky.opts.envIntensity;
    this.origin.copy(this.city.spawnWorld);
    // Only the sky is retained from the hidden OSM layer. Street builders own their walls.
    this.collision = new CollisionWorld(8);
    {
      for (const ch of this.city.scene.children) ch.visible = false;
      this.city.scene.traverse((o) => { const m=o as THREE.Mesh; if (!m.isMesh) return; let q: THREE.Object3D|null=o, inCity=false; while(q){ if(q.name==='City XL'){inCity=true;break;} q=q.parent; } if(!inCity) return; if(/road|ground|rail|bridge|depot|shelter|track/i.test(m.name)) return; m.visible=false; });
      const osmBlocks = this.city.scene.getObjectByName('XL_concrete');
      if (osmBlocks) osmBlocks.visible = false;
      this.city.scene.traverse((o) => {
        const m = o as THREE.Mesh; if (!m.isMesh || !m.geometry || !/^XL_/i.test(m.name)) return;
        if (/road|bridge|ground|rail|platform|track|depot|shelter/i.test(m.name)) return;
        m.visible = false;
      });
    }
    for (const child of [...this.city.scene.children]) this.scene.add(child);
    this.city.scene.clear();
    const sky = this.streetSky;
    sky.sun.visible = sky.hemi.visible = sky.dome.visible = true;
    sky.dome.renderOrder = 1000;
    sky.follow(this.origin);
    await yieldFrame();   // 城市并入后让出一帧，避免预载一次卡死主线程
    await this.loadStreetPBR();
    try {
      // 六站统一用地下站台 kit：SM_platform_xl 是露天/高架站型，放在 deckY(-8.6) 会从开口
      // 看到地面城市"漂浮"在头顶，站台也失去顶棚
      const kitFile = 'SM_platform_underground.glb';
      const kit = await this.ctx.assets.gltf('/assets/export/kit/' + kitFile);
      this.kitRoot = kit.scene.clone(true);
      buildPlatformShell(this.kitRoot);
      await finishMetroInterior(this.kitRoot, this.ctx.engine.renderer, this.ctx.assets, 'platform');
      this.kitRoot.updateMatrixWorld(true);
      this.kitRoot.traverse(o => {
        // The stock kit seals its east end. StationWorld continues through that wall.
        if (/^SM_PIS_Screen|^(SM_EndWall_East|COL_EndWall_E)$/.test(o.name)) {
          o.traverse(child => { child.visible = false; });
        }
      });
      await this.swapSignage(this.kitRoot);
      this.kitRoot.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const mats = Array.isArray(m.material) ? m.material : [m.material]; for (const mt of mats) { const sm = mt as THREE.MeshStandardMaterial; if (sm && sm.map && /Escalator_Step/i.test(sm.name || sm.map.name || '')) this.escalatorMaps.push(sm.map); } });
    } catch (e) { swallow('station.kit', e); this.kitRoot = null; }
    this.carTemplate = await new RideScene(this.ctx).stationCar(this.station);
    this.buildStationV2();
    this.buildArrivalBoards();
    // 站厅楼板直接用 platform kit 自带的 SM_Concourse_Slab（不再隐藏后另搭一套）
    // 记录站体实际包围盒：heightAt 只在这个范围内下沉到站台层，范围外一律地面
    {
      const box = new THREE.Box3();
      const size = new THREE.Vector3();
      this.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.geometry) return;
        if (!/^SM_/.test(m.name || '')) return;   // 只取站体自身的构件
        const wpos = new THREE.Vector3(); m.getWorldPosition(wpos);
        if (Math.abs(wpos.y - this.deckY) > 2.0) return;
        const b = new THREE.Box3().setFromObject(m);
        if (b.isEmpty()) return;
        box.union(b);
      });
      if (!box.isEmpty()) {
        box.getSize(size);
        // 用实测范围 + 4m 余量（不再按固定偏移夹紧，避免覆盖到没有几何的区域）
        (this as any).stationBox = {
          minX: box.min.x - 4, maxX: box.max.x + 4,
          minZ: box.min.z - 4, maxZ: box.max.z + 4,
        };
        console.warn('[station] 站体包围盒(实用值) x', Math.round(box.min.x - 4), '~', Math.round(box.max.x + 4),
          ' z', Math.round(box.min.z - 4), '~', Math.round(box.max.z + 4));
        console.warn('[station] 站体范围 x', Math.round(box.min.x), '~', Math.round(box.max.x), ' z', Math.round(box.min.z), '~', Math.round(box.max.z));
      }
    }
    const stationWalls = new Set(this.collision.segments());
    const stationPosts = new Set(this.collision.discs());
    await this.buildExitStreet(this.origin.x + 70, this.origin.z);
    if (this.guideAt) addStudies(this.scene, this.station, this.guideAt, this.collision);
    // Legacy street builders use 2D footprints. Bound only the newly created
    // obstacles so none of them block the concourse or the platform below.
    for (const wall of this.collision.segments()) if (!stationWalls.has(wall)) wall.y0 ??= 0;
    for (const post of this.collision.discs()) if (!stationPosts.has(post)) post.y0 ??= 0;
    await yieldFrame();   // 街区建完后让出一帧
    this.lightStreet(this.origin.x + 70, this.origin.z);
    // solid street walls framing the exit, like the reference city
    // XMK：这两组"街墙"盒子（±20/−28、±11/−16）正好落在光孝寺院红线内，会直接杵在殿前广场上，
    // 既挡视线也是那几道空气墙的碰撞来源，XMK 不摆
    for (const side of [-1, 1]) {
      if (this.station === 'XMK') break;
      const bx = this.origin.x + side * 20, bz = this.origin.z - 28;
      const h = side < 0 ? 18 : 15;
      this.box(14, h, 12, bx, h / 2, bz, new THREE.MeshStandardMaterial({ color: side < 0 ? 0x9b9185 : 0x8c9694, roughness: 0.88 }));
      this.box(14.5, 0.4, 12.5, bx, h + 0.2, bz, new THREE.MeshStandardMaterial({ color: 0x5f554a, roughness: 0.8 }), false);
      for (let f = 0; f < 5; f++) for (let w = 0; w < 4; w++) this.box(1.9, 1.3, 0.07, bx - 5.4 + w * 3.6, 4 + f * 2.6, bz + 6.05, new THREE.MeshStandardMaterial({ color: 0x26383f, roughness: 0.12, metalness: 0.65 }), false);
      for (let w = 0; w < 3; w++) this.box(3.4, 2.2, 0.08, bx - 4.5 + w * 5, 1.2, bz + 6.06, new THREE.MeshStandardMaterial({ color: 0x89b6bd, roughness: 0.12, metalness: 0.45, emissive: 0x1a3034, emissiveIntensity: 0.6 }), false);
      this.box(15.4, 0.45, 0.3, bx, 3.1, bz + 6.12, new THREE.MeshStandardMaterial({ color: side < 0 ? 0x7a4e3d : 0x3f6f78, roughness: 0.6 }), false);
      this.collision.addBox(bx, bz, 14, 12, 0, -1.5, 80);
    }
    // street canyon left/right of the exit, so the city reads like the reference
    for (const side of [-1, 1]) {
      if (this.station === 'XMK') break;
      const bx = this.origin.x + side * 11, bz = this.origin.z - 16;
      this.box(6, 12, 18, bx, 6, bz, new THREE.MeshStandardMaterial({ color: side < 0 ? 0x9b8f80 : 0x87908f, roughness: 0.88 }));
      this.box(6.5, 0.35, 18.4, bx, 12.2, bz, new THREE.MeshStandardMaterial({ color: 0x554b41, roughness: 0.8 }), false);
      const fx = bx - side * 3.02;
      for (let f = 0; f < 4; f++) for (let zz = 0; zz < 4; zz++) this.box(0.07, 1.25, 2.0, fx, 4.2 + f * 2.1, bz - 6.6 + zz * 4.4, new THREE.MeshStandardMaterial({ color: 0x26383f, roughness: 0.25, metalness: 0.3 }), false);
      for (let zz = 0; zz < 4; zz++) this.box(0.08, 2.2, 3.0, fx, 1.2, bz - 6.6 + zz * 4.4, new THREE.MeshStandardMaterial({ color: 0x89b6bd, roughness: 0.2, metalness: 0.2 }), false);
      this.box(0.3, 0.4, 17.4, fx, 3.1, bz, new THREE.MeshStandardMaterial({ color: side < 0 ? 0x7a4e3d : 0x3f6f78, roughness: 0.6 }), false);
      this.collision.addBox(bx, bz, 6, 18, 0, -1.5, 80);
    }
    // App applies the final light budget after the hall and all other geometry are ready.

    // 先清掉"有屋顶没楼身"的孤片，再合批
    try { const n = this.dropOrphanRoofs(); console.warn('[station] 清理漂浮屋顶:', n); } catch (e) { console.warn('[station] 漂屋检测失败', e); }
    // 全场合批：所有分站建造分支都走完后再合并（减少 draw call）
    try {
      const keepRe = /(train|car|board|door|psd|handrail-marker|metro-portal|shaft-hood|human|npc|guide|arrow|marker|spark|water|sky|glass|yanglou|villa)/i;
      const kitNodes = new Set<THREE.Object3D>();
      this.kitRoot?.traverse(node => { kitNodes.add(node); });
      const movingDoors = new Set(this.screenDoors.map(door => door.obj));
      const keep = (o: THREE.Object3D) => {
        // The hall is batched in local space already. Re-baking freezes the glass flaps
        // and feeds world coordinates to the local panel lighting.
        if (o === this.concourseGroup) return true;
        if (kitNodes.has(o)) {
          // Batch the repeating fixed frames. Keep animated leaves and sort
          // the transparent glazing independently from the opaque batches.
          if (movingDoors.has(o)) return true;
          if (o instanceof THREE.Mesh) {
            const materials = Array.isArray(o.material) ? o.material : [o.material];
            if (materials.some(mat => mat.transparent)) return true;
          }
        } else if (keepRe.test(o.name || '')) return true;
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return false;
        if ((mesh as any).isSkinnedMesh) return true;
        const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material | undefined;
        if (!mat) return true;
        if (!/Mesh(Standard|Basic|Lambert|Phong)Material/.test(mat.type)) return true;
        const std = mat as THREE.MeshStandardMaterial;
        if (std.map && (std.map as THREE.CanvasTexture).isCanvasTexture) return true;
        return false;
      };
      await yieldFrame();   // 合批前让出一帧
      // 统一材质尺度（写实 PBR）：只夹紧极端参数，不加滤镜
      try {
        const rep = applyStyle(this.scene);
        console.warn('[station] 材质规范:', rep.materials, '个，修 env', rep.envFixed, 'rough', rep.roughFixed, 'metal', rep.metalFixed, 'emissive', rep.emissiveFixed);
      } catch (e) { swallow('station.style', e); }
      const reused = dedupeMaterials(this.scene);
      // Separate floors before material merging; do not introduce horizontal grid chunks.
      const { merged, removed } = bakeStatic(this.scene, keep, 0, bounds => floorRegion(bounds, this.groundStation ? -Infinity : -1));
      merged.name = 'baked_scene';
      this.scene.add(merged);
      console.warn('[station] 全场合批: 合并', removed, '个网格 →', merged.children.length, '个绘制（复用材质', reused, '）');
      // 按包围盒把合批结果分成"地面以上 / 地下"两组，玩家在地下时隐藏地面组
      // 阴影预算：只让站点 140m 内的静态网格投射阴影，远处城市体量保留接收、不投射
    {
      let casters = 0, off = 0;
      merged.traverse((m) => {
        const mesh = m as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry) return;
        // The centre of a long material batch may be several blocks away.
        if (!mesh.castShadow) return;
        mesh.geometry.computeBoundingBox();
        const b = mesh.geometry.boundingBox!;
        const d = Math.hypot(THREE.MathUtils.clamp(this.origin.x,b.min.x,b.max.x)-this.origin.x,
          THREE.MathUtils.clamp(this.origin.z,b.min.z,b.max.z)-this.origin.z);
        if (d > 140) { if (mesh.castShadow) off++; mesh.castShadow = false; }
        else if (mesh.castShadow) casters++;
      });
      console.warn('[station] shadow.range: 近处投射', casters, '/ 远处关闭', off);
    }
    this.openEscalatorShaft(merged);
    this.cullSplit = this.classifyForCulling(merged);
    } catch (e) { console.warn('[station] 全场合批失败', e); }

    this.buildPeople();
    // Finish the hall before App budgets lights and prewarms shaders. Appending its lights
    // after the first rendered frame changed shader light counts while walking.
    await this.buildDeferred({ ref: ex.ref });
    const hallOrigin = this.concourseGroup?.position;
    if (hallOrigin) this.wetHall = createWetPlatform(this.ctx.engine, this.scene, hallOrigin.x + 20, this.hallY, hallOrigin.z - 2.8, true);
    this.wetPlatform = createWetPlatform(this.ctx.engine, this.scene, this.origin.x - 36, this.deckY, this.origin.z + 0.4);
    const streets = new CollisionWorld(8);
    for (const seg of this.collision.segments()) {
      if (seg.enabled === false || (seg.y1 ?? Infinity) < 0 || (seg.y0 ?? -Infinity) > 2) continue;
      streets.addSegment(seg.ax, seg.az, seg.bx, seg.bz);
    }
    for (const d of this.collision.discs()) {
      if ((d.y1 ?? Infinity) >= 0 && (d.y0 ?? -Infinity) <= 2) streets.addDisc(d.x,d.z,d.r);
    }
    this.streetGrid = new NavGrid(streets, this.origin.x - 200, this.origin.z - 450, this.origin.x + 420, this.origin.z + 180, 1.25);
    for (const side of [-1, 1]) {
      const { x, z } = this.origin;
      this.collision.addSegment(x - 0.3, z + side * 2.4, x - 0.3, z + side * 6, this.deckY, this.deckY + 3.2);
    }
    progress(1); this.state = 'ready';
  }

  private async buildChenjiaciPlaza(ex: number, ez: number) {
    await buildChenjiaciPlaza(this.cjcHost(), ex, ez);
  }

  /** 三个 Host 适配器：模块只拿到这份窄接口，StationWorld 自己的字段保持 private */
  private tyxlHost(): TyxlHost {
    return { station: this.station, scene: this.scene, collision: this.collision, ctx: this.ctx,
      registerClerk: (at, id) => {
        if (!this.guideAt) this.guideAt = at.clone();
        this.ctx.interactor.add({ id: 'mall-clerk-' + id, position: at.clone(), radius: 2.8, needsFacing: false,
          enabled: () => Math.abs(this.ctx.player.position.y - at.y) < 1.8, kind: 'shop', label: () => '天环店员 · 选购广州非遗',
          onActivate: () => {
            const mall = this.stData?.shops.find(shop => shop.id === 'TYXL-S3');
            if (mall) void this.openStall(mall, 'shop', at.x, at.z);
            this.guide?.select('back');
          } });
      },
      setTianhe: (state) => { (this as any).tianhe = state; } };
  }

  private streetHost(): StreetHost {
    return { collision: this.collision, scene: this.scene, station: this.station, box: (w, h, d, x, y, z, m, cast) => this.box(w, h, d, x, y, z, m, cast) };
  }

  private cjcHost(): CjcHost {
    return {
      scene: this.scene, collision: this.collision, ctx: this.ctx,
      box: (w, h, d, x, y, z, m, cast) => this.box(w, h, d, x, y, z, m, cast),
      cjcGround: (px, pz) => this.cjcGround(px, pz),
      addCjcMesh: (m) => { this.cjcMeshes.push(m); },
      addSideHall: (h) => { this.cjcSideHalls.push(h); },
      setCjcSite: (sx, sz, gateZ, doorZ) => {
        this.cjcGate.set(sx, 0.18, gateZ);
        this.cjcSite.set(sx, sz);
        this.cjcPlane = gateZ;
        this.cjcDoorZ = doorZ;
      },
      addCjcDoor: (d, seg) => { this.cjcDoors.push(d); this.cjcDoorSegs.push(seg); },
      setLandmark: (x, y, z) => { this.landmarkAt = new THREE.Vector3(x, y, z); },
    };
  }

  private xlHost(): XlHost {
    return {
      scene: this.scene, collision: this.collision, ctx: this.ctx, people: this.people,
      box: (w, h, d, x, y, z, m, cast) => this.box(w, h, d, x, y, z, m, cast),
      setLandmark: (x, y, z) => { this.landmarkAt = new THREE.Vector3(x, y, z); },
    };
  }

  private dskHost(): DskHost {
    return {
      station: this.station, scene: this.scene, collision: this.collision, ctx: this.ctx,
      markYlSeen: (which) => this.markYlSeen(which),
      setYanglou: (which, state) => { if (which === 'A') this.yanglouA = state; else this.yanglouB = state; },
    };
  }

  /** 陈家祠地面采样（实现在 stations/cjc.ts） */
  private cjcGround(px: number, pz: number): number | null {
    return cjcGround(this.cjcCtx(), px, pz);
  }

  private cjcSample(ix: number, iz: number): number {
    return cjcSample(this.cjcCtx(), ix, iz);
  }

  private cjcCtx() {
    return { site: this.cjcSite, plane: this.cjcPlane, cache: this.cjcCache, ray: this.cjcRay, meshes: this.cjcMeshes };
  }

  /** 按包围盒把静态网格分成"地面以上"和"地下"两组（跨界的保持常显） */
  private openEscalatorShaft(merged: THREE.Group) {
    // Imported city terrain can span the whole district. Cut the opening only in baked
    // surface meshes at ground level, keeping their original textures and coordinates.
    const opening = new THREE.Box3(
      new THREE.Vector3(this.origin.x + 6.7, -0.6, this.origin.z - 2.32),
      new THREE.Vector3(this.origin.x + 11.1, 0.31, this.origin.z + 2.32),
    );
    for (const mesh of merged.children) {
      if (!(mesh instanceof THREE.Mesh)) continue;
      const bounds = mesh.geometry.boundingBox as THREE.Box3;
      if (!bounds.intersectsBox(opening) || bounds.max.x - bounds.min.x < 25) continue;
      const source = mesh.material as THREE.Material;
      const material = source.clone();
      material.customProgramCacheKey = () => source.customProgramCacheKey() + '-shaft';
      material.onBeforeCompile = (shader, renderer) => {
        source.onBeforeCompile(shader, renderer);
        shader.uniforms.shaftMin = { value: opening.min };
        shader.uniforms.shaftMax = { value: opening.max };
        shader.vertexShader = 'varying vec3 shaftPosition;\n' + shader.vertexShader.replace(
          '#include <begin_vertex>', '#include <begin_vertex>\nshaftPosition = position;');
        shader.fragmentShader = 'varying vec3 shaftPosition; uniform vec3 shaftMin, shaftMax;\n' +
          shader.fragmentShader.replace('void main() {', `void main() {
            if (all(greaterThan(shaftPosition, shaftMin)) && all(lessThan(shaftPosition, shaftMax))) discard;`);
      };
      mesh.material = material;
    }
  }

  /** 删掉"有屋顶没楼身"的孤片：屋顶下方 12m 内没有任何墙体几何就隐藏（全城生效） */
  private dropOrphanRoofs(): number {
    type Item = { m: THREE.Mesh; box: THREE.Box3 };
    const roofs: Item[] = [];
    const bodies: Item[] = [];
    const box = new THREE.Box3();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry || !m.visible) return;
      const matName = (Array.isArray(m.material) ? m.material[0] : m.material)?.name || '';
      if (/baked_/.test(m.name || '')) return;   // 已合批的不处理（此函数在合批前调用）
      box.setFromObject(m);
      if (box.isEmpty()) return;
      const roofish = /Ridge|Roof|Eave|Tile/i.test(matName) || /ridge|roof|eave/i.test(m.name || '');
      (roofish ? roofs : bodies).push({ m, box: box.clone() });
    });
    if (!roofs.length || !bodies.length) return 0;
    // 网格加速：按 XZ 16m 分格
    const cell = 16, grid = new Map<string, Item[]>();
    for (const b of bodies) {
      const x0 = Math.floor(b.box.min.x / cell), x1 = Math.floor(b.box.max.x / cell);
      const z0 = Math.floor(b.box.min.z / cell), z1 = Math.floor(b.box.max.z / cell);
      for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
        const k = i + ',' + j;
        let arr = grid.get(k); if (!arr) grid.set(k, (arr = []));
        arr.push(b);
      }
    }
    let removed = 0;
    for (const r of roofs) {
      const yb = r.box.min.y;
      const x0 = Math.floor(r.box.min.x / cell), x1 = Math.floor(r.box.max.x / cell);
      const z0 = Math.floor(r.box.min.z / cell), z1 = Math.floor(r.box.max.z / cell);
      let supported = false;
      for (let i = x0; i <= x1 && !supported; i++) for (let j = z0; j <= z1 && !supported; j++) {
        for (const b of grid.get(i + ',' + j) ?? []) {
          // 支撑体必须"紧贴"屋顶下方（2m 内），且水平覆盖屋顶 footprint 的 40% 以上
          if (b.box.max.y > yb + 0.6 || b.box.max.y < yb - 2.5) continue;
          const ox = Math.min(b.box.max.x, r.box.max.x) - Math.max(b.box.min.x, r.box.min.x);
          const oz = Math.min(b.box.max.z, r.box.max.z) - Math.max(b.box.min.z, r.box.min.z);
          if (ox <= 0 || oz <= 0) continue;
          const rf = (r.box.max.x - r.box.min.x) * (r.box.max.z - r.box.min.z) || 1;
          if ((ox * oz) / rf < 0.4) continue;
          supported = true; break;
        }
      }
      if (!supported) { r.m.visible = false; removed++; }
    }
    return removed;
  }

  private classifyForCulling(root: THREE.Object3D): { above: THREE.Object3D[]; below: THREE.Object3D[] } {
    const above: THREE.Object3D[] = [];
    const below: THREE.Object3D[] = [];
    const box = new THREE.Box3();
    const splitY = this.groundStation ? -Infinity : -1;
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry) return;
      box.setFromObject(m);
      if (box.isEmpty()) return;
      if (m.name.startsWith('baked_escalator-')) return;
      if ((m.name || '').includes('shaft-hood')) return;   // 封板永远可见
      if (box.max.y <= splitY) below.push(m);
      else if (box.min.y >= splitY) above.push(m);
    });
    console.warn('[station] 楼层剔除分组: 地面', above.length, '地下', below.length);
    return { above, below };
  }

  private async buildXilangPlaza(ex: number, ez: number) {
    await buildXilangPlaza(this.xlHost(), ex, ez);
  }

  private box(w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, cast = true): THREE.Mesh {
    if (!this.staticRoot) { this.staticRoot = new THREE.Group(); this.staticRoot.name = 'static_root'; this.scene.add(this.staticRoot); }
    if (!this.staticUnitBox) this.staticUnitBox = new THREE.BoxGeometry(1, 1, 1);
    const o = new THREE.Mesh(this.staticUnitBox, m); o.scale.set(w, h, d); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; this.staticRoot.add(o); return o;
  }

  /** kit 缺失时的兜底：不再自建一套低模车站，直接跳过站体，仅保留城市与站台氛围 */
  private buildStation() {
    console.warn('[station] platform kit 缺失，跳过自建站体（' + this.station + '）');
  }

  private buildStationV2() {
    const o = this.origin;
    const s = this.scene;
    const kit = this.kitRoot;
    if (!kit) { this.buildStation(); return; }
    // platform local x spans +-72.3, z +-10, floor around y=0; put the east end under the exit
    kit.position.set(o.x - 72.3, this.deckY, o.z);
    s.add(kit);
    kit.traverse(obj => {
      const match = /^PSD_([NS])_Door_(\d+)-(\d+)(?:_([LR]))?$/.exec(obj.name);
      if (!match) return;
      if (match[4]) this.screenDoors.push({ obj, base: obj.position.x,
        slide: match[4] === 'L' ? -1 : 1, dir: match[1] === 'S' ? 1 : -1 });
    });
    if (!this.carTemplate) throw new Error('缺少可步入列车');
    const stations = this.ctx.line.stations.filter(st => st.explorable);
    const index = stations.findIndex(st => st.key === this.station);
    const lining = new THREE.MeshStandardMaterial({ color: 0x36383b, roughness: 1, side: THREE.BackSide });
    const tunnel = new THREE.CylinderGeometry(3.15, 3.15, 210, 18, 1, true).rotateZ(Math.PI / 2);
    // The east bore passes under the concourse. Leave space for the slab
    // without moving the track, side walls or the approach camera.
    const eastBore = tunnel.clone();
    const crown = eastBore.attributes.position;
    const tunnelY = this.deckY + 1.1;
    const soffit = this.hallY - 0.15 - tunnelY;
    for (let i = 0; i < crown.count; i++) {
      crown.setY(i, Math.min(crown.getY(i), soffit));
    }
    eastBore.computeVertexNormals();
    const rail = new THREE.MeshStandardMaterial({ color: 0x535457, roughness: 0.76 });
    const lamps = new THREE.MeshBasicMaterial({ color: 0xffe8b8 });
    for (const edge of [o.x - 144.6 - 105, o.x + 105]) {
      for (const track of [-7.48, 7.48]) {
        const wall = new THREE.Mesh(edge > o.x ? eastBore : tunnel, lining);
        wall.position.set(edge, tunnelY, o.z + track);
        s.add(wall);
        for (const gauge of [-0.72, 0.72]) this.box(210, 0.15, 0.07, edge, this.deckY - 1.08, o.z + track + gauge, rail, false);
        for (let i = -95; i < 105; i += 15) this.box(0.5, 0.12, 0.08, edge + i, this.deckY + 1.6, o.z + track + 2.8, lamps, false);
      }
    }
    for (const dir of [1, -1] as const) {
      const car = this.carTemplate.clone(true) as THREE.Group;
      car.name = 'station_train';
      s.add(car);
      const svc = new StationService(dir, o.x - 72.3 - dir * 11.4, o.z + dir * 7.48,
        this.deckY, this.station, stations[index + dir]?.key, car, this.ctx, this.screenDoors.filter(d => d.dir === dir));
      // 只有"玩家真的在这节车厢里"才接管（用位置判定，不依赖 occupied 标志）
      if (this.journeyMode) svc.onDepart = () => {
        // 同一帧里 update 可能被调用两次：已经被旅程接管就直接消费掉，别落回 handoff
        if ((svc as unknown as { journeyOwned?: boolean }).journeyOwned) return true;
        const pp = this.ctx.player.position;
        const inside = Math.abs(pp.z - svc.car.position.z) < 2.4 && Math.abs(pp.x - svc.car.position.x) < 13;
        console.warn('[journey] onDepart', { dir: svc.dir, occupied: svc.occupied, inside,
          px: +pp.x.toFixed(1), pz: +pp.z.toFixed(1), carX: +svc.car.position.x.toFixed(1) });
        return inside ? this.beginJourney(svc) : false;
      };
      this.services.push(svc);
    }
    // a few fill lights under the platform ceiling
    const stationKey = new THREE.DirectionalLight(0xe1edff, 0.83);
    stationKey.position.set(o.x - 43, this.deckY + 8, o.z - 2.6);
    stationKey.target.position.set(o.x - 39, this.deckY, o.z + 2.8);
    this.stationKey = stationKey;
    s.add(stationKey, stationKey.target);
    for (const [x, z, color] of [[-116, -1.8, 0xd7ecff], [-77, 2.2, 0xfce7cb], [-38, -1.9, 0xffebd3]]) {
      const lamp = new THREE.PointLight(color, 13, 18, 2);
      lamp.position.set(o.x + x, this.deckY + 3.03, o.z + z);
      s.add(lamp);
      this.stationLights.push({ l: lamp, i: lamp.intensity });
    }
    // stair shaft from platform level up to the street at the east end
    const wall = new THREE.MeshStandardMaterial({ color: 0x88959c, roughness: 0.85 });
    for (const side of [-1, 1]) {
      this.box(0.3, 3.2, 3.55, o.x - 0.15, this.deckY + 1.6, o.z + side * 4.225, wall, false);
    }
    const tread = new THREE.MeshStandardMaterial({ name: 'escalator-tread', color: 0x858887, roughness: 0.64, metalness: 0.36 });
    const nosing = new THREE.MeshStandardMaterial({ name: 'escalator-edge', color: 0xe4b548, roughness: 0.68 });
    const steps = 44, run = 11 / steps, rise = (this.hallY - this.deckY) / steps;
    for (let i = 0; i < steps; i++) {
      const x = o.x + (i + 0.5) * run;
      const y = this.deckY + (i + 1) * rise;
      this.box(run, rise + 0.12, 4.45, x, y - (rise + 0.12) / 2, o.z, tread, false);
      this.box(0.032, 0.012, 4.41, x - run / 2 + 0.016, y + 0.004, o.z, nosing, false);
    }
    this.box(0.4, 0.15, 4.45, o.x - 0.2, this.deckY - 0.075, o.z, tread, false);
    if (!this.handrailTex) { const c = document.createElement('canvas'); c.width = 64; c.height = 8; const g = c.getContext('2d')!; g.fillStyle = '#6e7370'; g.fillRect(0, 0, 64, 8); g.fillStyle = '#d7b25a'; g.fillRect(0, 0, 10, 8); const tx = new THREE.CanvasTexture(c); tx.wrapS = THREE.RepeatWrapping; tx.repeat.set(6, 1); this.handrailTex = tx; }
    const topY = this.hallY; const drop = topY - this.deckY; const midY = (topY + this.deckY) / 2;
    const stairLen = Math.hypot(11, drop); const stairAng = Math.atan2(drop, 11);
    for (const z of [-2.25, 2.25]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(stairLen, 0.1, 0.12), new THREE.MeshStandardMaterial({ color: 0x6e7370, roughness: 0.4, metalness: 0.6, map: this.handrailTex, emissive: 0x2a2210, emissiveIntensity: 0.3 }));
      rail.position.set(o.x + 5.5, midY + 0.95, o.z + z); rail.rotation.z = stairAng; s.add(rail);
      const belt = new THREE.Mesh(new THREE.BoxGeometry(stairLen, 0.14, 0.06), new THREE.MeshStandardMaterial({ color: 0x1b1d1c, roughness: 0.85, map: this.handrailTex, emissive: 0x2a2210, emissiveIntensity: 0.25 }));
      belt.position.set(o.x + 5.5, midY + 1.03, o.z + z); belt.rotation.z = stairAng; s.add(belt);
      if (!this.groundStation) this.box(stairLen, 1.0, 0.12, o.x + 5.5, midY + 0.45, o.z + z, new THREE.MeshPhysicalMaterial({ color: 0xa7ccd5, roughness: 0.1, transparent: true, opacity: 0.25 }), false).rotation.z = stairAng;
    }
    if (!this.groundStation) {
      // underground stair shaft: walls/ceiling hide the city ground underside
      for (const z of [-2.55, 2.55]) this.box(11.2, 8.8, 0.18, o.x + 5.5, -4.25, o.z + z, new THREE.MeshStandardMaterial({ color: 0xbdb5a7, roughness: 0.85 }), false);
      const soffit = new THREE.MeshStandardMaterial({ color: 0xb6b9b5, roughness: 0.8 });
      this.box(0.3, 5.7, 5.2, o.x - 0.15, this.deckY + 6.05, o.z, soffit, false);
      this.box(6.8, 0.16, 5.4, o.x + 3.4, -0.2, o.z, soffit, false);
      for (const x of [o.x + 1.5, o.x + 5, o.x + 8.5]) { const l = new THREE.PointLight(0xffe8c8, 4, 8, 1.6); l.position.set(x, 1.2, o.z); s.add(l); this.box(0.6, 0.05, 0.2, x, -0.35, o.z, new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffe1ac, emissiveIntensity: 1.6 }), false); }
    }
    // moving handrail markers: same speed as the escalator carry
    for (const zz of [-2.3, 2.3]) for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.04, 0.08), new THREE.MeshStandardMaterial({ color: 0xffe3a8, emissive: 0xffc56e, emissiveIntensity: 1.1 }));
      m.name = 'handrail-marker';
      const t0 = i / 5; m.position.set(o.x + 11 * t0, this.deckY + ((this.hallY) - this.deckY) * t0 + 0.9, o.z + zz); s.add(m); this.handrailMarkers.push(m);
    }
    // 扶梯井封板：地下抬头时挡住天空（不参与楼层剔除，否则站在地下会被隐藏）
    this.box(13, 0.22, 7.6, o.x + 5.5, 4.72, o.z, new THREE.MeshStandardMaterial({ color: 0x6f7679, roughness: 0.9 }), false).name = 'shaft-hood';
    // 站厅下沉后：井口还要在"街面标高附近"补一层盖板，否则从扶梯抬头直接看到天空
    this.box(52, 0.2, 12, o.x + 24, 0.16, o.z, new THREE.MeshStandardMaterial({ color: 0x5f6669, roughness: 0.95 }), false).name = 'shaft-hood';
    // 扶梯两侧墙碰撞：上升过程中不再穿墙（此前只有视觉墙或根本没有）
    this.collision.addSegment(o.x - 1.2, o.z - 2.95, o.x + 12.2, o.z - 2.95, this.deckY, this.hallY + 3);
    this.collision.addSegment(o.x - 1.2, o.z + 2.95, o.x + 12.2, o.z + 2.95, this.deckY, this.hallY + 3);
    for (const zx of [-2.2, 0.4, 3.0]) this.box(9.5, 0.05, 0.16, o.x + 5.5, 4.60, o.z + zx, new THREE.MeshBasicMaterial({ color: 0xffe8bf }), false).name = 'shaft-hood';
    // street-side portal
    for (const x of [o.x + 10.6]) for (const z of [-2.6, 2.6]) this.box(0.35, 4.2, 0.35, x, 2.1, o.z + z, new THREE.MeshStandardMaterial({ color: 0xd2c8b6, roughness: 0.8 }));
    this.box(0.35, 0.5, 6.0, o.x + 10.8, 4.0, o.z, new THREE.MeshStandardMaterial({ color: 0xd2c8b6, roughness: 0.8 })).name = 'metro-portal';
    for (const z of [-3.1, 3.1]) this.box(0.35, 3.6, 0.35, o.x + 13.0, 1.8, o.z + z, new THREE.MeshStandardMaterial({ color: 0xb8ad99, roughness: 0.8 })).name = 'metro-portal';
    this.box(0.35, 0.35, 6.6, o.x + 13.0, 3.6, o.z, new THREE.MeshStandardMaterial({ color: 0xb8ad99, roughness: 0.8 })).name = 'metro-portal';
    const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.6), new THREE.MeshStandardMaterial({ map: textBoard([{ text: '站厅 · 出口', size: 44, color: '#f5f2e5', weight: 700 }, { text: 'CONCOURSE · EXIT', size: 18, color: '#cbd8d4' }], 768, 170, '#2f5360'), roughness: 0.6, side: THREE.DoubleSide }));
    exitSign.position.set(o.x + 10.4, 3.3, o.z); exitSign.rotation.y = -Math.PI / 2; exitSign.name = 'metro-portal'; s.add(exitSign);
    // collision: platform sides, rear end, stair rails; city collision carries the street
    // 南北两侧各留 16m 缺口（通往地标），x=o.x 的横墙不再封死
    this.collision.addSegment(o.x - 145, o.z - 10.2, o.x - 8, o.z - 10.2, this.deckY - 1.5, this.deckY + 5);
    this.collision.addSegment(o.x + 8, o.z - 10.2, o.x + 26, o.z - 10.2, this.deckY - 1.5, this.deckY + 5);
    this.collision.addSegment(o.x - 145, o.z + 10.2, o.x - 8, o.z + 10.2, this.deckY - 1.5, this.deckY + 5);
    this.collision.addSegment(o.x + 8, o.z + 10.2, o.x + 26, o.z + 10.2, this.deckY - 1.5, this.deckY + 5);
    this.collision.addSegment(o.x - 145, o.z - 5.9, o.x - 145, o.z + 5.9, this.deckY - 1.5, this.deckY + 5);
    this.replacePlatformPeople(kit);
  }

  private replacePlatformPeople(kit: THREE.Object3D) {
    // Replace static mannequins embedded in the GLB with the same skinned
    // model used on the train. Each source material shares its instance
    // transforms, so collect each placement once before hiding the meshes.
    const poses = new Map<string, { position: THREE.Vector3; yaw: number }>();
    const instance = new THREE.Matrix4(), world = new THREE.Matrix4();
    const rotation = new THREE.Quaternion(), scale = new THREE.Vector3();
    const euler = new THREE.Euler(0, 0, 0, 'YXZ');
    kit.updateMatrixWorld(true);
    kit.traverse(mesh => {
      if (!(mesh instanceof THREE.Mesh) || Array.isArray(mesh.material) ||
          !mesh.material.name.startsWith('M_Human_')) return;
      mesh.visible = false;
      const instanced = mesh instanceof THREE.InstancedMesh;
      for (let i = 0; i < (instanced ? mesh.count : 1); i++) {
        if (instanced) {
          mesh.getMatrixAt(i, instance);
          world.multiplyMatrices(mesh.matrixWorld, instance);
        } else world.copy(mesh.matrixWorld);
        const position = new THREE.Vector3();
        world.decompose(position, rotation, scale);
        if (Math.abs(position.y - this.deckY) > 0.35) continue;
        const key = position.x.toFixed(2) + '/' + position.z.toFixed(2);
        poses.set(key, { position, yaw: euler.setFromQuaternion(rotation).y });
      }
    });

    const candidates = [...poses.values()].sort((a, b) => a.position.x - b.position.x);
    const count = Math.min(9, candidates.length);
    for (let i = 0; i < count; i++) {
      const { position, yaw } = candidates[Math.floor((i + 0.5) * candidates.length / count)];
      const actor = new Character(outfitFor('passenger', 93 + i * 13), 93 + i * 13);
      actor.name = 'platform-passenger';
      actor.position.copy(position);
      actor.rotation.y = yaw;
      actor.activity = i % 3 === 0 ? 'phone' : 'wait';
      actor.ensurePosed();
      this.collision.addDisc(position.x, position.z, 0.26, this.deckY, this.deckY + 1.75);
      this.scene.add(actor);
      this.people.push(actor);
    }
  }

  /** 站名去掉尾字"站"，用于地铁口横牌 */
  private get shortName() { return this.stationName.zh.replace(/站$/, ''); }

  private async loadStreetPBR() {
    const T = this.ctx.assets.texture.bind(this.ctx.assets);
    try {
      this.streetMaps.roadMap = await T('/assets/textures/pbr/asphalt_02_diffuse_2k.webp', { srgb: true, repeat: [104, 3] });
      this.streetMaps.roadNormal = await T('/assets/textures/pbr/asphalt_02_nor_gl_2k.webp', { srgb: false, repeat: [104, 3] });
      this.streetMaps.roadRough = await T('/assets/textures/pbr/asphalt_02_rough_2k.webp', { srgb: false, repeat: [104, 3] });
      this.streetMaps.walkMap = await T('/assets/textures/surfaces/T_Ground_Paving.png', { srgb: true, repeat: [1, 1] });
    } catch { /* keep flat fallbacks */ }
    const facades: Record<string, [string, string]> = {
      CJC: ['T_Fac_Lingnan.png', 'T_Fac_Lingnan_Rough.png'], XMK: ['T_Fac_OldRes.png', 'T_Fac_OldRes_Rough.png'],
      LSLY: ['T_Fac_ResTile.png', 'T_Fac_ResTile_Rough.png'], DSK: ['T_Fac_BrickRed.png', 'T_Fac_BrickRed_Rough.png'],
      TYXL: ['T_Fac_Commercial.png', 'T_Fac_Commercial_Rough.png'], XL: ['T_Fac_Concrete.png', 'T_Fac_Concrete_Rough.png'],
    };
    const pair = facades[this.station] ?? facades.CJC;
    try {
      this.streetMaps.facadeMap = await T('/assets/textures/surfaces/' + pair[0], { srgb: true, repeat: [3, 4] });
      this.streetMaps.facadeRough = await T('/assets/textures/surfaces/' + pair[1], { srgb: false, repeat: [3, 4] });
    } catch { /* flat wall fallback */ }
    const pbr = this.city.streetPbr;
    const wall = this.station === 'DSK' ? pbr?.brick : pbr?.concrete;
    this.facadeMaps = { map: wall?.map ?? this.streetMaps.facadeMap, rough: wall?.rough ?? this.streetMaps.facadeRough,
      normal: wall?.normal, glass: pbr?.glassNormal };
  }

  private async buildExitStreet(ex: number, ez: number) {
    this.stData = await this.ctx.api.station(this.station);
    const pf = STREET_PROFILES[this.station] ?? STREET_PROFILES.CJC;
    this.streetExitX = ex;
    const rw = pf.road, sw = pf.walk, front = rw / 2 + sw + pf.setback;
    await prepareDistrict(this.scene,this.ctx.assets,this.station);
    buildStreetSurface(this.streetHost(), ex, ez, pf, this.streetMaps);
    // 街区远楼按立面材质合批，屋顶共用实例几何。
    // 近处交给细节楼，远处只有轮廓 + 雾，街道两头不会再"突然断掉"
    const finishSkyline=buildSkyline(this.streetHost(), ex, ez);
    // 整条街廊的底层地面：一块铺到底，所有建筑/道具都有落脚点，路也不会"突然断掉"
    {
      const ground = new THREE.Shape();
      ground.moveTo(-530, -260).lineTo(1070, -260).lineTo(1070, 260).lineTo(-530, 260).closePath();
      const opening = new THREE.Path();
      opening.moveTo(6.7, -2.35).lineTo(6.7, 2.35).lineTo(11.1, 2.35).lineTo(11.1, -2.35).closePath();
      ground.holes.push(opening);
      const gm = new THREE.Mesh(new THREE.ShapeGeometry(ground), new THREE.MeshStandardMaterial({ color: 0x9d998e, roughness: 0.96 }));
      gm.rotation.x = -Math.PI / 2;
      gm.position.set(this.origin.x, 0.02, ez);
      gm.receiveShadow = true;
      this.scene.add(gm);
    }
    const pack = STATION_PACKS[this.station] ?? STATION_PACKS.CJC;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        if (side === -1) continue;
        const bx = ex + 9 + i * pf.bay;
        const store = ['陈记凉茶', '西关百货', '广府糖水', '老街五金', '同福茶楼'][i % 5];
        const block = buildStationBlock({ ...pack, store, storeSub: store + ' · 老铺' }, this.facadeMaps);
        block.rotation.y = side < 0 ? -Math.PI / 2 : Math.PI / 2;
        block.scale.y = 0.88 + (i % 3) * 0.1;
        // 按实际包围盒把整排骑楼推到退线外：原来只用 front 定位，楼身一半压在人行道/车行道上
        block.updateMatrixWorld(true);
        const bbB = new THREE.Box3().setFromObject(block);
        const halfZ = (bbB.max.z - bbB.min.z) / 2;
        const bz = ez + side * (front + halfZ + 0.8);
        block.position.set(bx, 0.18, bz);
        block.updateMatrixWorld(true);
        block.traverse(node => {
          if (node.name !== 'arcade-column') return;
          const foot = node.getWorldPosition(new THREE.Vector3());
          this.collision.addDisc(foot.x, foot.z, 0.31, 0, 3.4);
        });
        this.scene.add(block);
        this.blockBoxes.push(new THREE.Box3().setFromObject(block));
        this.collision.addBox(bx, bz + side * 4.95, 12, 9, 0, 0, 24);   // 地面层建筑：只在地面高度挡人
      }
    }
    const spec = LANDMARKS[this.station] ?? LANDMARKS.CJC;
    const lx = ex + 9 + 1.5 * pf.bay;
    const FILE: Record<string, string> = { CJC: 'Chenjiaci', XMK: 'Guangxiao', LSLY: 'Martyrs', DSK: 'Dongshan', TYXL: 'Tianhuan', XL: 'Steel' };
    const targetW: Record<string, number> = { CJC: 44, XMK: 114, LSLY: 30, DSK: 28, TYXL: 36, XL: 40 };
    if (this.station === 'XL') {
      await this.buildXilangPlaza(ex, ez);
      this.placeLandmarkGuide();
    } else if (this.station === 'CJC') {
      await this.buildChenjiaciPlaza(ex, ez);
      this.placeLandmarkGuide();
    } else if (this.station === 'LSLY') {
      await this.buildLSLYPark(ex, ez, front, lx);
    } else {
      let lm: THREE.Object3D;
      try {
        const glb = await this.ctx.assets.gltf('/assets/export/landmarks/' + (FILE[this.station] ?? 'Chenjiaci') + '.glb');
        lm = glb.scene.clone(true);
        const bb = new THREE.Box3().setFromObject(lm);
        const size = bb.getSize(new THREE.Vector3());
        const s = Math.min(0.86, (targetW[this.station] ?? 30) / Math.max(1, size.x));
        lm.scale.setScalar(s);
        const sb = new THREE.Box3().setFromObject(lm);
        const center = sb.getCenter(new THREE.Vector3());
        lm.position.set(lx - center.x, 0.18 - sb.min.y, ez - front - sb.max.z - 0.15);
        // 寺院投影开回来：不投影时殿身、檐口、斗拱全是平光，黄昏下整栋糊成一片白
        lm.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = true; } });
         this.scene.add(lm); if (this.station === 'TYXL') lm.visible = false;
        // XMK rebuilds its courtyard below. Register its visible faces after the cut.
        if (lm.visible && this.station !== 'XMK') registerWalls(this.collision,lm,{maxY:12});
        this.tuneLandmarkMaterials(lm);
        if (this.station !== 'XMK') this.placeLandmarkGuide();
        // 光孝寺：外挂内装模块（大殿地坪/发光顶棚/展墙）+ 室内灯
        if (this.station === 'XMK') {
          try {
            const gi = await this.ctx.assets.gltf('/assets/export/landmarks/Guangxiao_Interior_Module.glb');
            const inner = gi.scene.clone(true);
            inner.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = false; m.receiveShadow = true; } });
            lm.add(inner);
            lm.updateMatrixWorld(true);
            const ib = new THREE.Box3().setFromObject(inner);
            const ic = ib.getCenter(new THREE.Vector3());
            this.guideAt = new THREE.Vector3(ic.x + 2.75, ib.min.y + 0.3, ic.z + 2.5);
            this.placeLandmarkGuide();
            for (const off of [-8, 0, 8]) {
              const lamp = new THREE.PointLight(0xffe5bf, 18, 18, 1.35);
              lamp.position.set(ic.x + off, ib.min.y + 4.6, ic.z);
              lamp.castShadow = false;
              this.scene.add(lamp);
            }
            this.scene.add(new THREE.HemisphereLight(0xd6e0ee, 0x4a4038, 0.18));
            (this as any).gxInnerAt = ic.toArray();

            // 大门：左右门扇（模型里已切出门洞，门扇原点在铰链）
            // 门扇以 base64 内联，直接 parse：静态路径在 dev/prod 下会被回落到 index.html
            const parseDoor = async (b64: string) => {
              try {
                const bin = atob(b64);
                const buf = new Uint8Array(bin.length);
                for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
                const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
                return await new GLTFLoader().parseAsync(buf.buffer, '');
              } catch (e) { console.warn('[gx-door] parse 失败:', e); return null; }
            };
            const doorL = await parseDoor(GX_DOOR_L);
            const doorR = await parseDoor(GX_DOOR_R);
            if (doorL && doorR) {
              const dg = new THREE.Group();
              dg.add(doorL.scene.clone(true));
              dg.add(doorR.scene.clone(true));
              dg.traverse((o) => { o.userData.movingLeaf = true; const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
              lm.add(dg);
              lm.updateMatrixWorld(true);
              (this as any).gxDoors = dg;
              (this as any).gxDoorT = 0;                 // 0 关 / 1 开
              (this as any).gxDoorOpen = false;
              const dw = new THREE.Vector3();
              // 用门扇自身位置（dg 本身没有偏移，取子物体才有意义）
              const leaf = dg.children[0] as THREE.Object3D | undefined;
              if (leaf) leaf.getWorldPosition(dw); else dg.getWorldPosition(dw);
              (this as any).gxDoorAt = dw.toArray();
              // 门口通道：清掉门洞正前方与门内范围里的碰撞段，保证能走进去
              const dz0 = dw.z - 2.0, dz1 = dw.z + 6.0;
              this.collision.cutRect(dw.x - 3.6, dz0, dw.x + 3.6, dz1, s => (s.y0 ?? 0) >= 0);   // 只剪掉门洞范围，墙的两端保留
              // 门口交互：E 开 / 关
              this.ctx.interactor.add({
                id: 'gx-door', kind: 'generic',
                position: new THREE.Vector3(dw.x, dw.y + 1.2, dw.z + 6 * s),
                radius: 5.0, needsFacing: false,
                label: () => ((this as any).gxDoorOpen ? 'E 关上殿门' : 'E 推开殿门'),
                onActivate: () => {
                  (this as any).gxDoorOpen = !(this as any).gxDoorOpen;
                  this.ctx.ui.toast((this as any).gxDoorOpen ? '殿门开启' : '殿门关闭', 'ok', 1600);
                },
              });
            }
          } catch { /* 没有内装模块时不影响主流程 */ }
        }
        if (this.station === 'XMK') {
          // 黄昏直射光 2.3 + 环境 0.85 下，寺院的白灰墙和灰瓦会一起过曝成一片白：
          // 固有色压到 0.52/0.50/0.46（略偏暖）、环境反射降到 0.3，保住瓦的灰和木构的红棕
          const dimMat = new Set<THREE.Material>();
          lm.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            for (const raw of (Array.isArray(m.material) ? m.material : [m.material])) {
              const mat = raw as THREE.MeshStandardMaterial;
              if (!mat || dimMat.has(mat)) continue;
              dimMat.add(mat);
              if (mat.color) { mat.color.r *= 0.52; mat.color.g *= 0.50; mat.color.b *= 0.46; }
              mat.envMapIntensity = 0.3;
              mat.needsUpdate = true;
            }
          });
          // 光孝寺：按殿身墙体做碰撞（南面带门洞），坐标为 Blender 世界坐标 × s 后平移到地标原点
          const ox = lx - center.x, oz = ez - front - 0.15 - sb.max.z;
          // 清掉落在寺院占地内的原有街区碰撞，避免“空气墙”和穿模
          const cw = (sb.max.x - sb.min.x) / 2 + 2.0, cd = (sb.max.z - sb.min.z) / 2 + 2.0;
          const ccx = lx, ccz = oz + (sb.min.z + sb.max.z) / 2;
          this.collision.cutRect(ccx - cw, ccz - cd, ccx + cw, ccz + cd, s => (s.y0 ?? 0) >= 0);   // 裁剪而非整段删除
          const GX: Array<[number, number, number, number, number]> = [
            [0, -42, 14, 9, 0.95], [0, 2, 24, 14, 1.2], [-38, -24, 9, 7, 0.75], [-38, -6, 9, 7, 0.75],
            [38, -24, 9, 7, 0.75], [38, -6, 9, 7, 0.75], [-33, 30, 8, 6, 0.65], [-11, 30, 8, 6, 0.65],
            [11, 30, 8, 6, 0.65], [33, 30, 8, 6, 0.65], [-56, 0, 8, 6, 0.65], [56, 0, 8, 6, 0.65],
          ];
          const pads: Array<{ x: number; z: number; hw: number; hd: number; y: number }> = [];
          for (const [bx, by, bw, bd, ph] of GX) {
            const wx = ox + bx * s, wz = oz - by * s;
            const hw = (bw * s) / 2, hd = (bd * s) / 2;
            // The public approach ends at the outer mountain gate, not behind the inner hall walls.
            if (bx === 0 && by === -42) this.landmarkDoor = new THREE.Vector3(wx, 0.18, ez - front + 2.6);
            pads.push({ x: wx, z: wz, hw: ((bw + 1.4) * s) / 2, hd: ((bd + 1.4) * s) / 2, y: 0.18 + ph * s });
          }
          registerWalls(this.collision,lm,{maxY:4.5,minHeight:.65,minLength:.08});
          const doors = (this as any).gxDoors as THREE.Group | undefined;
          if (doors) {
            const box = new THREE.Box3().setFromObject(doors);
            const z = (box.min.z + box.max.z) / 2;
            this.templeDoor = this.collision.addSegment(box.min.x,z,box.max.x,z,box.min.y,box.max.y);
          }
          (this as any).xmkPads = pads;

          // 院子里的城市几何要跟着碰撞一起清：之前只 filterSegments，街区体块还杵在殿前
          const yard = new THREE.Box3(
            new THREE.Vector3(ccx - cw, -8, ccz - cd),
            new THREE.Vector3(ccx + cw, 80, ccz + cd),
          );
          const keepCity = /road|ground|pavement|sidewalk|kerb|grass|lawn|water|rail|track/i;
          const lmMeshes = new Set<THREE.Object3D>();
          lm.traverse((o) => lmMeshes.add(o));
          this.scene.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh || !m.geometry) return;
            if ((m as unknown as THREE.InstancedMesh).isInstancedMesh) return;
            if (lmMeshes.has(o) || keepCity.test(m.name)) return;
            const b = new THREE.Box3().setFromObject(m);
            const bs = b.getSize(new THREE.Vector3());
            if (bs.x > 60 || bs.z > 60) return;   // 合并过的大地坪/路网保持不动
            if (yard.intersectsBox(b)) m.visible = false;
          });

          // 寺院地坪：只铺到寺院红线内，绝不越到人行道/车道。
          // 以前是 bbox 外扩 5m（2m 余量 + 再加 6m），板压在马路和人行道下面，
          // 顶面又与街面同高（0.18），大面积共面闪烁、边沿还会露出来。
          const plaza = new THREE.MeshStandardMaterial({ color: 0xa8a294, roughness: 0.94 });
          const halfW = (sb.max.x - sb.min.x) / 2, halfD = (sb.max.z - sb.min.z) / 2;
          const pW = halfW * 2 + 1.6;
          const pFar = ccz - halfD - 0.8;
          const pNear = Math.min(ccz + halfD + 0.8, ez - front - 0.05);
          const pD = Math.max(2, pNear - pFar), pCz = (pNear + pFar) / 2;
          const slab = this.box(pW, 0.42, pD, ccx, 0.18 - 0.21, pCz, plaza, false);
          slab.renderOrder = -1;
          const kerb = new THREE.MeshStandardMaterial({ color: 0x8f897c, roughness: 0.9 });
          this.box(pW, 0.30, 0.5, ccx, 0.15, pNear - 0.25, kerb, false);
          this.box(pW, 0.30, 0.5, ccx, 0.15, pFar + 0.25, kerb, false);


          // 周边街坊：复用全线同一套 modularKit（店面、窗、女儿墙、空调机、店招都在）。
          // 西侧 x < ex+72 是站厅（concourseGroup 铺到那里），再摆楼会整栋穿进大厅，所以只补东侧；
          // 北侧贴着寺院东墙用 2 层，南侧沿着既有店铺往东续排，保持街面不断头
          const lowPack = { ...pack, floors: 2, cols: 3 };
          for (const rx of [96, 114, 132]) {
            const bx = ex + rx, bz = ez - front - 0.2;
            const blk = buildStationBlock(lowPack, this.facadeMaps);
            blk.position.set(bx, 0.18, bz);
            blk.rotation.y = -Math.PI / 2;
            blk.name = 'GX_Ring';
            this.scene.add(blk);
            this.collision.addBox(bx, bz - 4.95, 12, 9, 0, 0, 24);
          }
          for (const rx of [51, 65, 79]) {
            const bx = ex + rx, bz = ez + front + 0.2;
            const blk = buildStationBlock(pack, this.facadeMaps);
            blk.position.set(bx, 0.18, bz);
            blk.rotation.y = Math.PI / 2;
            blk.name = 'GX_Ring';
            this.scene.add(blk);
            this.collision.addBox(bx, bz + 4.95, 12, 9, 0, 0, 24);
          }
          // 外墙四面（南面留出山门洞口）
          const WH = 65 * s, WD = 45 * s, gate = 9 * s;
          this.collision.addSegment(ox - WH, oz - WD, ox + WH, oz - WD);
          this.collision.addSegment(ox - WH, oz + WD, ox - gate, oz + WD);
          this.collision.addSegment(ox + gate, oz + WD, ox + WH, oz + WD);
          this.collision.addSegment(ox - WH, oz - WD, ox - WH, oz + WD);
          this.collision.addSegment(ox + WH, oz - WD, ox + WH, oz + WD);
        }
        if (this.station === 'CJC') {
          // ground the whole compound on a stone terrace and remove stale city walls from its forecourt
          const w = sb.max.x - sb.min.x, d = sb.max.z - sb.min.z;
          const cx = lx, cz = lm.position.z + (sb.min.z + sb.max.z) / 2;
          this.collision.cutRect(cx - (w / 2 + 9), cz - (d / 2 + 9), cx + (w / 2 + 9), cz + (d / 2 + 9));
          const stone = new THREE.MeshStandardMaterial({ color: 0x9a9487, roughness: .92 });
          this.box(w + 4.0, .48, d + 4.0, cx, .24, cz, stone, false);
          this.box(w + 2.6, .55, d + 2.6, cx, .52, cz, new THREE.MeshStandardMaterial({ color: 0xaaa294, roughness: .9 }), false);
          lm.position.y += .52;
          this.collision.addBox(cx, cz, w * .88, d * .88);
          // front steps
          for (let i = 0; i < 3; i++) this.box(10 - i * 1.5, .18, 1.0, cx + w / 2 + 0.2 + i * .9, .10 + i * .15, cz, stone, false);
          // stone lions + planters along the frontage
          for (const sz of [-9, 9]) {
            this.box(1.2, .7, 1.5, cx + w / 2 + 1.2, .35, cz + sz, stone);
            const head = new THREE.Mesh(new THREE.SphereGeometry(.55, 8, 6), stone); head.position.set(cx + w / 2 + 1.2, 1.0, cz + sz); this.scene.add(head);
          }
          // low tiled wall extensions so the frontage reads as a compound, not a floating box
          for (const side of [-1, 1]) {
            for (let i = 0; i < 2; i++) {
              const wx = cx + side * (w / 2 + 5 + i * 10);
              this.box(10, 2.6, .6, wx, 1.3, cz - d / 2 + 1, stone, false);
              const rt = new THREE.Mesh(new THREE.BoxGeometry(10.6, .22, 1.6), new THREE.MeshStandardMaterial({ color: 0x3e4848, roughness: .8 }));
              rt.position.set(wx, 2.72, cz - d / 2 + 1); rt.rotation.z = side * .06; this.scene.add(rt);
            }
          }
        }
      } catch {
        lm = spec.build(); lm.position.set(lx, 0.18, ez - front); lm.scale.setScalar(0.86); this.scene.add(lm);
      }
      this.landmarkAt = new THREE.Vector3(lx, 0.18, ez - front + 2.6);

    // 东山洋楼 A：独立一栋（含内厅与楼梯），放在地标东侧
    if (this.station === 'DSK') await buildDongshanVillas(this.dskHost(), lx, ez, front);
    // 地标通道：按 landmarkAt 的实际方位铺人行道（六站通用）
    if (this.landmarkAt) {
      const walkM = new THREE.MeshStandardMaterial({ color: 0xbfbab1, roughness: 0.93 });
      const ax0 = ex, az0 = ez;
      const dx2 = this.landmarkAt.x - ax0, dz2 = this.landmarkAt.z - az0;
      const len = Math.hypot(dx2, dz2);
      if (len > 12) {
        const ang = Math.atan2(dz2, dx2);
        const path = new THREE.Mesh(new THREE.BoxGeometry(len + 10, 0.16, 15), walkM);
        path.position.set(ax0 + dx2 / 2, 0.10, az0 + dz2 / 2);
        path.rotation.y = -ang;
        path.receiveShadow = true;
        this.scene.add(path);
        // The street already has kerbs. A second diagonal kerb would cut across the driving lanes.
        console.warn('[station] 地标通道朝向', Math.round((ang * 180) / Math.PI) + '°', '长度', Math.round(len));
      }
    }
    this.placeLandmarkGuide();   // 必须在 landmarkAt 赋值之后
    // 程序化方块合批：材质去重 → 按材质合并几何
    if (this.staticRoot) {
      try {
        const reused = dedupeMaterials(this.staticRoot);
        const { merged, removed } = bakeStatic(this.staticRoot, () => false, 0, bounds => floorRegion(bounds, this.groundStation ? -Infinity : -1));
        this.staticRoot.add(merged);
        console.warn('[station] 方块合批: 复用材质', reused, '合并网格', removed, '→', merged.children.length, '个绘制');
      } catch (e) { console.warn('[station] 合批失败', e); }
    }
    // 静态资源去重：把参数相同的材质合成一个实例（合批的前置条件）
    try {
      const reused = dedupeMaterials(this.scene);
      console.warn('[station] 材质去重复用:', reused);
    } catch (e) { console.warn('[station] 材质去重失败', e); }

    if (this.station === 'TYXL') {
      await buildTianhePlaza(this.tyxlHost(), lx, ez, front);
      // 旧程序化天环穹顶：与导入的 GLB 重叠，隐藏掉
      const lm = this.scene.getObjectByName('tianhuan');
      if (lm) lm.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && /tianhuan|dome|shell/i.test(m.name ?? '')) m.visible = false;
      });
    }

    // 讲解员要站在地标前
    }
    finishSkyline();
    const kiosk = buildMetroEntrance(this.shortName, this.stationName.en);
    // 六个可出站站统一摆一座 D 口地铁亭（样式一致，站名按站取），
    // 站在街面就能认出"从哪下站"，进站口同时是回站交互点
    {
      // Keep the canopy clear of the landmark forecourt and the arcade row.
      const south = this.station === 'XMK' || this.station === 'LSLY';
      const f = south ? -1 : 1;
      const kx = ex - 10, kz = ez - f * (front + 3.2);
      this.metroAt = new THREE.Vector3(kx, 0.18, kz); this.metroFacing = f;

      await finishEntrance(kiosk, this.ctx.assets);
      kiosk.position.set(kx, 0.18, kz);
      kiosk.rotation.y = south ? Math.PI : 0;
      this.scene.add(kiosk);
      // 铺装台面要能踩上去：heightAt 读的是 xmkPads，这里复用同一张表
      const padList = ((this as any).xmkPads as Array<{ x: number; z: number; hw: number; hd: number; y: number }> | undefined) ?? ((this as any).xmkPads = []);
      padList.push({ x: kx, z: kz, hw: 7.0, hd: 4.3, y: 0.26 });
      this.collision.addBox(kx, kz - f * 0.65, 6.8, 3.8, 0, 0, 1.4);
      kiosk.traverse(o => {
        if (o.name === 'entrance-post') this.collision.addDisc(kx + f * o.position.x, kz + f * o.position.z, 0.21, 0, 3.6);
      });
      this.collision.addBox(kx - f * 6.7, kz + f * 5.4, 4, 0.9, 0, 0, 0.5);
      for (const side of [-1,1]) this.collision.addSegment(kx + side * 3.65, kz + f * 3.68, kx + side * 6.3, kz + f * 3.68, 0, 1.7);
      for (const side of [-1, 1]) this.collision.addBox(kx + side * 7.55, kz - f * 0.2, 1.1, 7.6, 0, 0, 0.5);
      const stripe = new THREE.MeshStandardMaterial({color: 0xc3c0b4, roughness: 0.83});
      // Let aggregate show through the paint at the same scale as the adjacent road.
      if (this.streetMaps.roadMap) {
        stripe.map = this.streetMaps.roadMap;
        stripe.onBeforeCompile = shader => {
          shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
            vec3 grain = texture2D(map, vMapUv).rgb;
            diffuseColor.rgb *= .42 + .63 * smoothstep(.018, .195, grain.r);
          `);
        };
      }
      const trees: [number, number][] = [];
      for (const side of [-1, 1]) for (const offset of [10.4, 15.5, 21.2]) {
        const x = kx + side * offset, z = kz + f * 4.5;
        trees.push([x,z]);
        this.collision.addDisc(x, z, 0.24, 0, 3.6);
      }
      // Shared alpha-tested crowns have a natural silhouette without transparency sorting.
      const foliage = await this.ctx.assets.texture('/assets/textures/surfaces/T_Leaf_Card.png', {wrap:false});
      const banyan=await this.ctx.assets.texture('/assets/textures/surfaces/banyan.webp',{wrap:false});
      addStreetTrees(this.scene, trees, 19+this.station.charCodeAt(0), 1.28, foliage, f,banyan);
      if (this.station === 'TYXL') {
        // Mid-rise podiums frame the plaza, leaving the footpath down the centre open.
        for (const [offset,depth,height] of [[-19,50,25],[9,64,17],[-4,96,31],[24,58,39],[42,57,37]]) {
          const x=kx+offset,z=kz-depth;
          districtTower(this.scene,height>32?'office':'housing',x,z,16,height,13,height,true).castShadow=true;
          this.collision.addBox(x,z,16,13,0,0,height);
        }
        const avenue: Array<[number,number]> = [];
        for (const dx of [-7,4,15,26,37,48,59,70,94,105]) {
          const x=kx+dx,z=kz-16;
          avenue.push([x,z]);this.collision.addDisc(x,z,.18,0,3.5);
        }
        addStreetTrees(this.scene,avenue,77,1.15,foliage,undefined,banyan);
      }
      // Stagger street frontages behind the entrance while keeping the landmark axis clear.
      // Each occupied lot owns both its render footprint and its ground-level boundary.
      const courts:Record<string,number[][]>={
        DSK:[[18,31,15,14],[-8,46,17,12],[34,49,13,17],[29,27,13,16]],
        CJC:[[21,10,12,11],[47,67,19,24],[29,32,14,16],[23,42,18,21],[-24,45,16,15],[8,91,18,24]],
        XL:[[-22,34,18,17],[-4,49,15,9]],
        LSLY:[[-24,40,18,24],[15,42,14,12],[32,55,15,31]],
        XMK:[[20,34,17,17],[-12,43,14,21],[3,57,15,14]],
        TYXL:[[27,38,14,16],[42,71,21,32],[66,103,17,41],[-35,89,21,46]]
      };
      const shadeTrees:[number,number][]=[];
      for(const [offset,depth,w,h] of courts[this.station]??[]){
        const x=kx+offset*f,z=kz-f*depth,d=12;
        const free=!this.collision.segments().some(s=>s.enabled!==false &&
          (s.y0??0)<2 && (s.y1??Infinity)>.2 &&
          Math.min(s.ax,s.bx)<x+w/2+1 && Math.max(s.ax,s.bx)>x-w/2-1 &&
          Math.min(s.az,s.bz)<z+d/2+1 && Math.max(s.az,s.bz)>z-d/2-1);
        if(!free || this.collision.discs().some(o=>Math.abs(o.x-x)<w/2+1 && Math.abs(o.z-z)<d/2+1))continue;
        const skin=this.station==='TYXL'?'office':this.station==='DSK'||(this.station==='XL'&&h<12)?'brick':'housing';
        districtTower(this.scene,skin,x,z,w,h,d,depth,true).castShadow=true;
        this.collision.addBox(x,z,w,d,0,.12,h+.12);
        for(const dx of [-.32,.3]){
          const tx=x+w*dx,tz=z+f*6.76;
          shadeTrees.push([tx,tz]);this.collision.addDisc(tx,tz,.18,0,3.5);
        }
      }
      if(shadeTrees.length)addStreetTrees(this.scene,shadeTrees,93,1.36,foliage);
      if (south || this.station === 'DSK' || this.station === 'CJC') {
        // Add a second residential layer behind the heritage street, away from landmark doors.
        for (const [offset,depth,h] of [[-33,69,29],[-12,83,31],[9,73,22],[31,86,37]]) {
          const x=kx+offset,z=kz-f*(depth+(this.station==='CJC'?68:0));
          districtTower(this.scene,this.station==='DSK' && offset===9?'brick':'housing',x,z,18,h,15,h,true);
          this.collision.addBox(x,z,18,15,0,0,h);
        }
      }
      if (this.station !== 'TYXL') {
        const distance = this.station === 'CJC' || this.station === 'XL' ? 170 : 118;
        const skyline = new THREE.MeshStandardMaterial({
          color:0xa0a6a5, roughness:0.89, map:await this.ctx.assets.texture('/assets/textures/surfaces/T_Fac_OldRes.png', {repeat:[4,5]})
        });
        const ledge = new THREE.MeshStandardMaterial({color:0xbcb5a8,roughness:.88});
        for (let i = -5; i <= 5; i++) {
          const h = 12 + (i*i*7 + 6*i + 43) % 17;
          const x = kx + i * 23, z = kz - f * (distance + (i%3)*9);
          districtTower(this.scene,this.station === 'DSK' && i%2 ? 'brick' : 'housing',x,z,22,h,14,i+5);
          this.box(22.6,.36,14.6,x,h,z,ledge,false);
          this.box(11,1.6,9,x-2,h+0.7,z,skyline,false);
          this.collision.addBox(x,z,22,14,0,0,h);
        }
      }
      // Station-specific street furniture, away from the central pedestrian crossing.
      const iron=new THREE.MeshStandardMaterial({color:0x40433e,metalness:.42,roughness:.55});
      if(this.station==='XMK'||this.station==='TYXL'){
        const poleX=kx+f*9.12, poleZ=kz+f*3.92;
        this.box(.16,6.25,.16,poleX,3.25,poleZ,iron);
        this.collision.addDisc(poleX,poleZ,.11,0,6.4);
        this.box(.12,.12,1.65,poleX,6.32,poleZ+f*.76,iron);
        this.box(.46,.14,.88,poleX,6.33,poleZ+f*1.73,iron);
        if(this.station==='TYXL'){
          this.box(.42,1.15,.32,poleX,3.36,poleZ+f*.14,iron);
          for(let i=0;i<3;i++){
            const lens=new THREE.Mesh(new THREE.CircleGeometry(.128,12),
              new THREE.MeshBasicMaterial({color:i===0?0xeb6143:0x191e1b}));
            lens.position.set(poleX,3.71-i*.35,poleZ+.308);this.scene.add(lens);
          }
        }else{
          for(const dx of [-21,-42]){
            this.box(.13,6.25,.13,poleX+dx,3.25,poleZ,iron);
            this.collision.addDisc(poleX+dx,poleZ,.09,0,6.4);
            for(const y of [5.55,5.78,6.01]){
              const cable=new THREE.QuadraticBezierCurve3(new THREE.Vector3(poleX,y,poleZ),
                new THREE.Vector3(poleX+dx/2,y-.91,poleZ),new THREE.Vector3(poleX+dx,y,poleZ));
              this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(cable,10,.016,4),iron));
            }
          }
        }
      }
      if(this.station==='XL'){
        // Elevated conveyor bridge between the furnaces. Keep the walkable yard below clear.
        const steel=new THREE.MeshStandardMaterial({color:0x56483a,roughness:.69,metalness:.63});
        const z=kz-46;
        for(const y of [18.8,20.6])this.box(29,.16,.42,kx+9,y,z,steel);
        for(let i=0;i<16;i++){
          const beam=this.box(.125,2.55,.19,kx-4.6+1.81*i,19.7,z,steel);
          beam.rotation.z=i%2?.79:-.79;
        }
        for(const x of [kx-5.4,kx+23.4]){
          this.box(.38,20.6,.38,x,10.3,z,steel);
          this.collision.addBox(x,z,.38,.38,0,0,20.6);
        }
      }
      if(['DSK','CJC','LSLY'].includes(this.station)){
        const garden=this.station==='LSLY',brick=this.station==='DSK';
        const masonry=new THREE.MeshStandardMaterial({
          map:await this.ctx.assets.texture('/assets/textures/surfaces/T_Brick_Qing.png',{repeat:[4,1]}),
          color:brick?0xff9976:0x908d82,roughness:.92});
        const side=this.station==='CJC'?-1:1;
        const x=kx+f*side*14.9,z=kz-f*3.1;
        const h=garden?.43:brick?2.8:2.15;
        this.box(12,h,.28,x,h/2,z,masonry);
        this.box(12.2,.12,.44,x,h,z,iron);
        for(let i=-6;i<=6;i+=3){
          this.box(.36,h+.25,.4,x+i,(h+.25)/2,z,masonry);
          this.box(.47,.11,.52,x+i,h+.28,z,iron);
        }
        if(garden){
          for(let i=-40;i<=40;i++)this.box(.032,1.51,.032,x+i*.15,1.23,z,iron);
          for(const y of [.66,1.85])this.box(12,.06,.06,x,y,z,iron);
        }
        this.collision.addBox(x,z,12.36,.36,0,0,garden?2:h+.25);
        const grove:[number,number][]=[];
        for(const dx of [-5,-1,4]){
          grove.push([x+dx,z-f*1.35]);
          this.collision.addDisc(x+dx,z-f*1.35,.21,0,3.7);
        }
        addStreetTrees(this.scene,grove,64,garden?1.63:1.36,foliage,undefined,banyan);
      }
      const paint = (x:number,z:number,w:number,d:number) => {
        const slab = this.box(w, .012, d, x, .233, z, stripe, false);
        slab.receiveShadow = true;
        slab.geometry = slab.geometry.clone();
        const uv = slab.geometry.getAttribute('uv');
        for (let j=0;j<uv.count;j++) uv.setXY(j,(x-ex+43+w*(uv.getX(j)-.5))/693,.5-(z-ez+d*(.5-uv.getY(j)))/rw);
      };
      for (let z = -rw / 2 + 0.55; z < rw / 2 - 0.25; z += 0.92)
        paint(kx - f*5.6, ez + z, 4.6, .43);
      for (const side of [-1,1]) paint(kx-f*5.6+side*3.15,ez+side*rw*.24,.23,rw*.46);
      if(this.station==='TYXL'){
        for(let i=-4;i<8;i++)for(const lane of [-9.9,-6.4,-3.2,0,3.2,6.4,9.9])
          paint(kx+1.5+i*6.2,ez+lane,3.55,.16);
      }
      (this as any).xmkBackAt = new THREE.Vector3(kx, 0.18, kz + f * 4.7);
      // 背景楼脚下没有地面（城市地面只铺到街边），所以整排楼看起来悬空——先补一块场地
      this.box(96, 0.12, 44, kx + 4, 0.06, kz + 22, new THREE.MeshStandardMaterial({ color: 0xb6b1a6, roughness: 0.95 }), false).receiveShadow = true;
    }
    // 街西侧场地 + 实体街坊：原来那里只有天，镜头朝西是一大片空
    {
      const westGround = new THREE.MeshStandardMaterial({ color: 0xb6b1a6, roughness: 0.95 });
      this.box(150, 0.12, 40, ex - 46, 0.06, ez + 26, westGround, false).receiveShadow = true;
      for (const [bx,h] of [[ex-74,15],[ex-58,21],[ex-42,13]]) {
        districtTower(this.scene,this.station==='DSK'?'brick':'housing',bx,ez+26,14,h,12,h);
        this.collision.addBox(bx,ez+26,14,12,0,0,h);
      }
    }
    {
      // Foreground masonry, glazing and external shades use a single tinted batch.
      const bays: THREE.Matrix4[] = [], colors: number[] = [];
      const detail = (x:number,y:number,z:number,w:number,h:number,d:number,c:number) => {
        bays.push(new THREE.Matrix4().makeScale(w,h,d).setPosition(x,y,z));
        colors.push(c);
      };
      for (const [x,z,h] of [[ex-33,ez-27,14],[ex-50,ez-27,23],[ex-32,ez+29,12],[ex-48,ez+29,20]]) {
        const face = Math.sign(ez-z);
        detail(x,h+.23,z,14.5,.34,12.5,0xc9c3b5);
        // Shade the ground floor and break up the side wall with rainwater pipes.
        const trim = this.station==='DSK' ? 0xbca484 : 0x888b82;
        const hood = this.station==='XL' ? 0x7a4933 : this.station==='TYXL' ? 0x244252 : 0x435347;
        for(const dz of [-4,0,4]){
          detail(x+7.56,2.89,z+dz,1.22,.12,3.85,hood);
          detail(x+8.15,2.77,z+dz,.065,.19,3.85,hood);
        }
        for(const sign of [-1,1]){
          detail(x+7.09,h/2+.16,z+sign*5.78,.13,h,.12,trim);
          detail(x+sign*6.7,h/2+.16,z+face*6.06,.13,h,.12,trim);
        }
        detail(x-2.4,h+1.09,z-1,4.8,1.65,3.8,0x8b8678);
        detail(x-2.4,h+1.95,z-1,5.1,.16,4.1,0xb3aa98);
        const floors = Math.round(h/3.15), step=h/floors;
        for (let level=1;level<floors;level++) {
          const y = .12 + step * level;
          detail(x,y,z+face*6,14.15,.13,.53,0xb8b09f);
          detail(x+7,y,z,.54,.13,12.15,0xb8b09f);
          // Projecting balcony recesses, drip edges and condenser housings above the footpath.
          const dz = level%2 ? -3 : 3;
          detail(x+7.29,y,z+dz,.72,.16,2.84,0x9a9489);
          for (const up of [.23,.91]) detail(x+7.6,y+up,z+dz,.055,.058,2.84,0x4c4d47);
          for (let k=-6;k<=6;k++) detail(x+7.6,y+.49,z+dz+k*.22,.04,.86,.04,0x474843);
          detail(x-4.9,y+.44,z+face*6.23,.95,.62,.46,0xc4bdb1);
          for(let k=-2;k<=2;k++) detail(x-4.9,y+.44+k*.087,z+face*6.47,.79,.042,.035,0x5b5e59);
        }
      }
      const windows = new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({roughness:.69}),bays.length);
      bays.forEach((matrix,i)=>{windows.setMatrixAt(i,matrix);windows.setColorAt(i,new THREE.Color(colors[i]));});
      this.scene.add(windows);
      for (const [dx,h,dz] of [[-66,17,-27],[-50,23,-27],[-33,14,-27],[-64,15,29],[-48,20,29],[-32,12,29]]) {
        const block = districtTower(this.scene,this.station==='DSK'?'brick':this.station==='TYXL'?'retail':'housing',ex+dx,ez+dz,14,h,12,h);
        block.castShadow = true;
        this.collision.addBox(ex+dx,ez+dz,14,12,0,0,h);
      }
    }
    // 站体搬走后留在街心的门架（远看像一块悬空白板）：按位置+颜色精确隐藏
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      const mat = m.material as THREE.MeshStandardMaterial | undefined;
      if (!m.isMesh || !mat || !mat.color) return;
      m.updateWorldMatrix(true, false);
      const p = new THREE.Vector3().setFromMatrixPosition(m.matrixWorld);
      const dx = p.x - this.origin.x, dz = Math.abs(p.z - this.origin.z);
      if (dx < 8 || dx > 20 || dz > 6 || p.y < 2) return;
      const hex = mat.color.getHexString();
      const isPortal = hex === 'b8ad99' || hex === 'd2c8b6' || (hex === 'ffffff' && m.geometry?.type === 'PlaneGeometry');
      if (isPortal) m.visible = false;
    });
    // 清掉站在街区空地里的闲人（x 在街道起点以西、y 在地面高度）：他们没有落脚点
    for (const p of [...this.people]) {
      if (p.position.y > -1 && p.position.x < this.origin.x - 1) {
        p.removeFromParent();
        const i = this.people.indexOf(p); if (i >= 0) this.people.splice(i, 1);
      }
    }
    this.landmarkSpec = spec;
    this.addStalls(ex, ez, front);
    infillShops(this.scene, this.collision, this.station, ex, ez, front);
    const streetState: StreetState = { signals: this.signals, crossings: this.crossings, traffic: this.traffic };
    const streetLeaves = await this.ctx.assets.texture('/assets/textures/surfaces/T_Leaf_Card.png', {wrap:false});
    buildStreetFurniture(this.streetHost(), ex, ez, rw, sw, pf, streetState, streetLeaves);
    this.entranceProbe=bakeDistrictLight(this.scene,kiosk,this.ctx.engine.renderer,this.ctx.engine.quality==='low');
    this.crossings = streetState.crossings;
    this.traffic = streetState.traffic;
    for (let i = 0; i < 8; i++) {
      const side = i % 2 ? 1 : -1;
      const walkZ = ez + side * (rw / 2 + sw * 0.5);
      let pts: THREE.Vector3[]; let crossIdx = 0;
      if (i % 4 === 1) {
        // queue at the curb, cross at one of the zebra crossings, wait again
        const cx = this.crossings[0] ?? ex + 14; crossIdx = 0; const qx = i === 1 ? -0.8 : 0.8;
        pts = [new THREE.Vector3(cx + qx, 0.18, ez - side * (rw / 2 + sw * 0.3)), new THREE.Vector3(cx + qx, 0.18, ez - side * (rw / 2 + sw * 0.3)), new THREE.Vector3(cx + qx, 0.18, ez + side * (rw / 2 + sw * 0.3))];
      } else if (i % 4 === 2) {
        // walk up to a shopfront, pause, walk back
        pts = [new THREE.Vector3(ex + 34 + i * 6, 0.18, walkZ), new THREE.Vector3(ex + 34 + i * 6, 0.18, ez + side * (rw / 2 + sw + pf.setback - 0.6)), new THREE.Vector3(ex + 50 + i * 6, 0.18, walkZ)];
      } else {
        pts = [new THREE.Vector3(ex + 24 + i * 6, 0.18, walkZ), new THREE.Vector3(ex + 150 + i * 4, 0.18, walkZ)];
      }
      const c = new Character(outfitFor(i % 2 ? 'passenger' : 'tourist', 71 + i), 71 + i);
      c.position.copy(pts[0]); c.activity = 'walk'; c.speed = 0.95 + i * 0.08;
      this.scene.add(c); this.streetWalkers.push({ c, speed: c.speed, points: pts, idx: 1, wait: i % 4 === 1 ? 1.2 : 0, cross: i % 4 === 1, queue: pts[0].clone(), crossIdx });
    }
    // 出站导视牌已随站体迁移删除：原来立在路中央/人行道上没有依托，六站统一去掉
  }

  private lightStreet(ex: number, ez: number) {
    const exitFill = new THREE.PointLight(0xffd9a4, 5, 18, 1.6); exitFill.position.set(ex + 2, 3.4, ez); this.scene.add(exitFill);
  }

  private async swapSignage(root: THREE.Object3D) {
    const swaps: Array<[string, string]> = [
      ['M_Sign_StationName', 'T_Sign_StationName_CJC'], ['M_PSD_Header_A', 'T_PSD_Header_CJC_A'], ['M_PSD_Header_B', 'T_PSD_Header_CJC_B'],
      ['M_Sign_Dir_AL', 'T_Sign_Direction_CJC_AL'], ['M_Sign_Dir_AR', 'T_Sign_Direction_CJC_AR'], ['M_Sign_Dir_BL', 'T_Sign_Direction_CJC_BL'], ['M_Sign_Dir_BR', 'T_Sign_Direction_CJC_BR'],
      ['M_PIS', 'T_PIS_CJC'], ['M_LineMap', 'T_LineMap_Poster_CJC'], ['M_Sign_Exit', 'T_Sign_Exit_CJC'],
    ];
    const names = new Set(swaps.map(([m]) => m)); const by = new Map<string, THREE.MeshStandardMaterial[]>();
    root.traverse((o) => { const mesh = o as THREE.Mesh; if (!mesh.isMesh) return; const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.MeshStandardMaterial[]; for (const m of mats) { if (!names.has(m.name)) continue; const c = m.clone(); c.userData.shared = false; if (Array.isArray(mesh.material)) mesh.material = (mesh.material as THREE.Material[]).map((x) => x === m ? c : x); else mesh.material = c; const arr = by.get(c.name) ?? []; arr.push(c); by.set(c.name, arr); } });
    await Promise.all(swaps.map(async ([mat, file]) => {
      const mats = by.get(mat); if (!mats?.length) return;
      try { const tex = await this.ctx.assets.texture('/assets/textures/signage/' + file.replace('CJC', this.station) + '.png', { wrap: false, flipY: false }); for (const m of mats) { const prev = m.map; if (prev) { tex.offset.copy(prev.offset); tex.repeat.copy(prev.repeat); tex.wrapS = prev.wrapS; tex.wrapT = prev.wrapT; } m.map = tex; if (m.emissiveMap) m.emissiveMap = tex; m.needsUpdate = true; } } catch { }
    }));
  }

  private decorateCar(car: THREE.Group) {
    if (car.userData.decoratedSeats) return;
    car.userData.decoratedSeats = true;
    const seatMat = new THREE.MeshStandardMaterial({ color: 0xc9ccce, roughness: 0.3, metalness: 0.75 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(15, 0.16, 0.62), seatMat); seat.position.set(0, 0.5, -0.55); car.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(15, 0.72, 0.08), seatMat); back.position.set(0, 0.88, -0.8); back.rotation.x = -0.10; car.add(back);
    const under = new THREE.Mesh(new THREE.BoxGeometry(15, 0.36, 0.06), new THREE.MeshStandardMaterial({ color: 0x2b2d2f, roughness: 0.7 })); under.position.set(0, 0.22, -0.9); car.add(under);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(15, 0.06, 0.06), new THREE.MeshStandardMaterial({ color: 0xc96235, roughness: 0.6 })); stripe.position.set(0, 0.12, -0.96); car.add(stripe);
  }

  private buildArrivalBoards() {
    // Two front-facing textures keep the lettering readable and the track arrows correct
    // both at the foot of the escalator and when approaching from the train.
    const panel = new THREE.PlaneGeometry(5.6, 0.86);
    for (const face of [-1, 1]) {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 160;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.generateMipmaps = false;
      texture.minFilter = THREE.LinearFilter;
      const material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
      const panels = [9, 57, 105].map(distance => {
        const mesh = new THREE.Mesh(panel, material);
        mesh.name = 'arrival-board';
        mesh.position.set(this.origin.x - distance + face * 0.04, this.deckY + 2.51, this.origin.z);
        mesh.rotation.y = face * Math.PI / 2;
        this.scene.add(mesh);
        return mesh;
      });
      this.boards.push({ face, texture, panels });
    }
    this.drawBoard();
  }

  private drawBoard() {
    for (const { face, texture } of this.boards) {
      const g = (texture.image as HTMLCanvasElement).getContext('2d')!;
      g.fillStyle = '#16212a';
      g.fillRect(0, 0, 1024, 160);
      g.font = 'bold 53px sans-serif';
      this.services.forEach((service, i) => {
        const arrow = service.dir === face ? '←' : '→';
        const destination = service.dir === 1 ? '广州东站' : '西朗';
        g.fillStyle = i ? '#9fd0c8' : '#ffd479';
        g.fillText(arrow + ' 往' + destination, 36, 61 + i * 76);
        g.fillText(service.status(), 550, 61 + i * 76);
      });
      texture.needsUpdate = true;
    }
  }

  private buildPeople() {
    const o = this.origin;
    for (let i = 0; i < 10; i++) {
      const q = new Character(outfitFor(i % 3 ? 'passenger' : 'tourist', 80 + i), 7);
      // 只在人行道上摆 NPC：原来 z 到 +31 直接扎进临街楼里（半身嵌进墙）
      const zBase = o.z + 8.2 + (i % 2) * 1.5;
      q.position.set(o.x + [-24, -18, -12, -6, 0, 6, 12, 18, 24, 30][i], 0, zBase);
      q.activity = i % 3 === 0 ? 'talk' : i % 4 === 0 ? 'idle' : 'walk';
      q.userData.baseZ = q.position.z;
      if (q.activity === 'talk' || q.activity === 'idle') this.collision.addDisc(q.position.x, q.position.z, 0.42);
      q.traverse((obj) => { const m = obj as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); this.scene.add(q); this.people.push(q);
    }
  }

  /** 烈士陵园站打卡地标：1:1 园林（320×440m），牌楼正对街道，园内可走、可打卡。 */
  private async buildLSLYPark(ex: number, ez: number, front: number, lx: number) {
    const glb = await this.ctx.assets.gltf('/models/lsly_park_core.glb');
    const park = glb.scene.clone(true);
    const bb0 = new THREE.Box3().setFromObject(park);
    const size0 = bb0.getSize(new THREE.Vector3());
    const s = 260 / Math.max(1, size0.x);
    park.scale.setScalar(s);
    const sb = new THREE.Box3().setFromObject(park);
    const pz = ez - front - 1.2 + 6 * s;
    park.position.set(lx, 0.18 - sb.min.y, pz);
    park.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = true; } });
    this.scene.add(park);

    // Blender (x,y) → 世界坐标
    const W = (x: number, y: number) => new THREE.Vector3(lx + x * s, 0.18, pz - y * s);

    // 地面：程序化砖缝贴图 + 法线（砖缝有凸起），主轴另用大块方砖
    const mkTex = (cv: HTMLCanvasElement, rx: number, ry: number) => {
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rx, ry);
      t.anisotropy = this.ctx.engine.maxAnisotropy;
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    };
    const normalFromHeight = (h: HTMLCanvasElement) => {
      const hg = h.getContext('2d')!;
      const src = hg.getImageData(0, 0, 256, 256).data;
      const out = document.createElement('canvas'); out.width = out.height = 256;
      const og = out.getContext('2d')!;
      const img = og.createImageData(256, 256);
      const at = (x: number, y: number) => src[((((y + 256) % 256) * 256) + ((x + 256) % 256)) * 4] / 255;
      for (let y = 0; y < 256; y++) {
        for (let x = 0; x < 256; x++) {
          const dx = (at(x + 1, y) - at(x - 1, y)) * 2.2;
          const dy = (at(x, y + 1) - at(x, y - 1)) * 2.2;
          const len = Math.hypot(dx, dy, 1);
          const i = (y * 256 + x) * 4;
          img.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
          img.data[i + 1] = ((-dy / len) * 0.5 + 0.5) * 255;
          img.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
          img.data[i + 3] = 255;
        }
      }
      og.putImageData(img, 0, 0);
      const t = new THREE.CanvasTexture(out);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = this.ctx.engine.maxAnisotropy;
      t.needsUpdate = true;
      return t;
    };
    const makeTiles = (cells: number, base: string, groove: string, lineW: number) => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 256;
      const g = cv.getContext('2d')!;
      g.fillStyle = base; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 2600; i++) {
        const v = 190 + ((Math.random() * 46) | 0);
        g.fillStyle = 'rgba(' + v + ',' + (v - 2) + ',' + (v - 7) + ',0.3)';
        g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
      }
      const hc = document.createElement('canvas'); hc.width = hc.height = 256;
      const hg = hc.getContext('2d')!;
      hg.fillStyle = '#ffffff'; hg.fillRect(0, 0, 256, 256);
      const step = 256 / cells;
      g.strokeStyle = groove; g.lineWidth = lineW;
      hg.strokeStyle = '#2a2a2a'; hg.lineWidth = lineW + 2;
      for (let i = 0; i <= cells; i++) {
        const p = i * step;
        g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 256); g.stroke();
        g.beginPath(); g.moveTo(0, p); g.lineTo(256, p); g.stroke();
        hg.beginPath(); hg.moveTo(p, 0); hg.lineTo(p, 256); hg.stroke();
        hg.beginPath(); hg.moveTo(0, p); hg.lineTo(256, p); hg.stroke();
      }
      return { cv, hc };
    };
    const paveT = makeTiles(4, '#d6d3cc', 'rgba(96,92,86,0.75)', 6);
    const grassT = (() => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 256;
      const g = cv.getContext('2d')!;
      g.fillStyle = '#8a9c58'; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 4500; i++) {
        const r = 88 + ((Math.random() * 46) | 0), gr = 116 + ((Math.random() * 52) | 0), b = 58 + ((Math.random() * 36) | 0);
        g.fillStyle = 'rgba(' + r + ',' + gr + ',' + b + ',0.3)';
        g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
      }
      return cv;
    })();
    this.isolateMaterials(park);
    const paveMap = mkTex(paveT.cv, 60, 60);
    const paveNrm = normalFromHeight(paveT.hc); paveNrm.repeat.set(60, 60);
    const grassMap = mkTex(grassT, 90, 90);
    park.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      for (const raw of (Array.isArray(m.material) ? m.material : [m.material])) {
        const mat = raw as THREE.MeshStandardMaterial;
        if (!mat || mat.userData.__tuned) continue;
        mat.userData.__tuned = true;
        const n = (mat.name || '').toLowerCase();
        if (/innerwall|innerfloor|display/.test(n)) {
          // 内厅是封闭体积，室外光进不去：给内表面一点自发光当"环境光"
          mat.emissive = new THREE.Color(0x4a443a);
          mat.emissiveIntensity = 1.0;
        }
        if (/glow/.test(n)) { mat.emissiveIntensity = 2.2; }
        if (/pave|stone|concrete/.test(n)) {
          mat.map = paveMap; mat.normalMap = paveNrm; mat.normalScale = new THREE.Vector2(1.0, 1.0);
          if (mat.color) mat.color.multiplyScalar(0.98);
        } else if (/grass|leaf|bush|soil|flower/.test(n)) {
          mat.map = grassMap;
          if (mat.color) mat.color.multiplyScalar(1.0);
        }
        mat.roughness = Math.max(mat.roughness ?? 0.9, 0.93);
        // 内厅是布尔掏空后的内表面，单面渲染会被剔除 → 双面 + 提亮自发光
        mat.side = THREE.DoubleSide;
        if (mat.emissive && mat.emissive.getHex() !== 0) mat.emissiveIntensity = Math.max(mat.emissiveIntensity ?? 1, 1.4);
        mat.needsUpdate = true;
      }
    });

    // 内厅照明：只加两盏（纪念堂 / 圆楼），不触碰 16 盏点光预算
    for (const gy of [178, 200, 222]) {
      const lp = W(-96, gy);
      const lamp = new THREE.PointLight(0xffedd8, 28, 30, 1.6);
      lamp.position.set(lp.x, 8.2, lp.z);
      lamp.castShadow = false; this.scene.add(lamp);
    }
    // 补一层半球光：内厅没有死黑角落（强度很低，不影响室外观感）
    const insideAmb = new THREE.HemisphereLight(0xd6e0ee, 0x4a4038, 0.28);
    this.scene.add(insideAmb);
    const rotLamp = new THREE.PointLight(0xffedd8, 22, 26, 1.6);
    const rp = W(46, 288); rotLamp.position.set(rp.x, 6.8, rp.z);
    rotLamp.castShadow = false; this.scene.add(rotLamp);

    // These meshes are already merged by the author. Additional box LODs were
    // baked into the near view and duplicated the translation of the hall.

    // 主轴：单独一张大块方砖（2×2 格 / 256px），铺在轴线正中
    const axisT = makeTiles(2, '#cfc9bd', 'rgba(88,83,76,0.8)', 8);
    const axisMap = mkTex(axisT.cv, 1.6, 46);
    const axisNrm = normalFromHeight(axisT.hc); axisNrm.repeat.set(1.6, 46);
    const axisGeo = new THREE.PlaneGeometry(6.4, 330);
    const axisMat = new THREE.MeshStandardMaterial({ map: axisMap, normalMap: axisNrm, roughness: 0.95, metalness: 0 });
    const axisMesh = new THREE.Mesh(axisGeo, axisMat);
    axisMesh.rotation.x = -Math.PI / 2;
    axisMesh.position.set(lx, 0.205, pz - 190 * s);
    axisMesh.receiveShadow = true;
    this.scene.add(axisMesh);

    // 污渍 / 落叶贴片：12 张，随机散布在主轴上
    const decalTex = (() => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128;
      const g = cv.getContext('2d')!;
      g.clearRect(0, 0, 128, 128);
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * Math.PI * 2, r = Math.random() * 44;
        const x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r;
        const rad = 4 + Math.random() * 12;
        const leaf = Math.random() < 0.45;
        g.fillStyle = leaf ? 'rgba(122,126,56,0.8)' : 'rgba(66,62,54,0.62)';
        g.beginPath(); g.ellipse(x, y, rad, rad * (leaf ? 0.55 : 1), Math.random() * 3, 0, Math.PI * 2); g.fill();
      }
      const t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    })();
    const decalMat = new THREE.MeshStandardMaterial({ map: decalTex, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    for (let i = 0; i < 12; i++) {
      const w = 3 + Math.random() * 3;
      const dg = new THREE.Mesh(new THREE.PlaneGeometry(w, w), decalMat);
      dg.rotation.x = -Math.PI / 2;
      dg.rotation.z = Math.random() * Math.PI * 2;
      const along = 20 + i * 26 + Math.random() * 10;
      dg.position.set(lx + (Math.random() - 0.5) * 9, 0.212, pz - along * s);
      this.scene.add(dg);
    }

    const footprint = new THREE.Box3().setFromObject(park);
    (this as any).lslyParkBox = footprint.clone();
    (this as any).lslyParkRoot = park;
    this.cleanLSLYOverlaps();

    // 碰撞：牌楼只挡柱子（三间可穿）、带门洞的建筑用"四边墙 + 门口缺口"
    const walled = (cx: number, cy: number, hw: number, hd: number, side: 'N' | 'S' | 'E' | 'W', gap: number) => {
      const x0 = cx - hw, x1 = cx + hw, y0 = cy - hd, y1 = cy + hd;
      const seg = (ax: number, ay: number, bx: number, by: number) => {
        const p = W(ax, ay), q = W(bx, by);
        this.collision.addSegment(p.x, p.z, q.x, q.z);
      };
      if (side === 'S') { seg(x0, y0, cx - gap, y0); seg(cx + gap, y0, x1, y0); } else seg(x0, y0, x1, y0);
      if (side === 'N') { seg(x0, y1, cx - gap, y1); seg(cx + gap, y1, x1, y1); } else seg(x0, y1, x1, y1);
      if (side === 'W') { seg(x0, y0, x0, cy - gap); seg(x0, cy + gap, x0, y1); } else seg(x0, y0, x0, y1);
      if (side === 'E') { seg(x1, y0, x1, cy - gap); seg(x1, cy + gap, x1, y1); } else seg(x1, y0, x1, y1);
    };
    // 牌楼四柱
    for (const px of [-9.4, -3.4, 3.4, 9.4]) {
      const p = W(px, 6);
      this.collision.addBox(p.x, p.z, 0.9 * s, 0.9 * s);
    }
    // 方尖碑基座、圆楼、碑廊、长廊、服务房、两座院落外的展厅
    for (const [cx, cy, hw, hd] of [
      [0, 360, 13, 13], [46, 288, 15.5, 15.5], [22, 104, 3.2, 47], [138, 158, 3.2, 31],
      [-142, 300, 6, 21], [-142, 120, 6, 18], [40, 408, 24, 6],
    ] as Array<[number, number, number, number]>) {
      const w = W(cx, cy);
      this.collision.addBox(w.x, w.z, hw * s, hd * s);
    }
    // 可进入的建筑：门洞留缺口（Blender 坐标：+X 东、-Y 南）
    walled(-96, 200, 12, 21, 'E', 3.2);     // 纪念堂（门朝东）
    walled(126, 382, 18, 15, 'S', 1.8);     // 院落 1
    walled(-105, 345, 18, 15, 'S', 1.8);    // 院落 2
    walled(122, 62, 13, 8, 'S', 2.0);       // 展厅 1
    walled(-124, 336, 13, 8, 'S', 2.0);     // 展厅 2
    walled(-21, 8, 4, 3.5, 'W', 1.4);       // 门房（西侧那栋，门朝东）
    walled(21, 8, 4, 3.5, 'E', 1.4);        // 门房（东侧那栋，门朝西）
    const a = W(-152, 0), b = W(-16, 0), c = W(16, 0), d = W(152, 0);
    const e = W(152, 420), f = W(-152, 420);
    this.collision.addSegment(a.x, a.z, b.x, b.z);
    this.collision.addSegment(c.x, c.z, d.x, d.z);
    this.collision.addSegment(a.x, a.z, f.x, f.z);
    this.collision.addSegment(d.x, d.z, e.x, e.z);
    this.collision.addSegment(f.x, f.z, e.x, e.z);
    const l1 = W(80, 168), l2 = W(100, 292);
    this.collision.addBox(l1.x, l1.z, 56 * s, 54 * s);
    this.collision.addBox(l2.x, l2.z, 40 * s, 35 * s);

    // 打卡点
    this.landmarkAt = W(0, 8);
    const add = (id: string, x: number, y: number, label: string) => this.ctx.interactor.add({
      id, kind: 'info', position: W(x, y), radius: 7.0, needsFacing: false,
      label: () => label, onActivate: () => this.ctx.ui.toast(label, 'ok', 3600),
    });
    add('lsly-gate', 0, 12, '烈士陵园 · 石牌楼');
    add('lsly-monument', 0, 330, '烈士纪念碑 · 46m');
    add('lsly-rotunda', 46, 288, '圆形纪念堂 · 环形柱廊');
    add('lsly-hall', -70, 200, '烈士陵园纪念堂');
    add('lsly-pavilion', 78, 152, '湖心亭 · 长堤');

    // 讲解员：站在纪念堂门口，按 E 逐段讲解园史
    // The GLB origin includes the lake bed. The hall podium finishes at local y=1.4.
    const floor = park.position.y + 1.4 * s;
    const guidePos = W(-94, 199).setY(floor);
    const center = W(-96, 200);
    (this as any).xmkPads = [{ x: center.x, z: center.z, hw: 12*s, hd: 21*s, y: floor }];
    this.landmarkDoor = W(-81, 200);
    registerWalls(this.collision,park,{maxY:floor+1.7,area:{x:guidePos.x,z:guidePos.z,radius:18}});
    this.guideAt = guidePos;
    const guide = new Character(outfitFor('tourist', 417), 7);
    guide.position.copy(guidePos);
    this.collision.addDisc(guidePos.x, guidePos.z, 0.45, floor, floor + 1.8);
    guide.rotation.y = 0;
    guide.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    this.scene.add(guide);
    (this as any).guideNpc = guide;
    const script = [
      '讲解员：1954 年，广州市政府为纪念 1927 年广州起义牺牲的烈士，在此兴建烈士陵园。',
      '讲解员：园正中 46m 的方尖碑是广州起义纪念碑，碑身逐层收分，取“枪杆子里面出政权”之意。',
      '讲解员：西侧纪念堂陈列烈士遗物；东侧圆形纪念堂以环形柱廊环抱草顶穹窿，寓意生生不息。',
      '讲解员：每年清明，市民沿着这条中轴线献花，从石牌楼一路走到碑前。',
    ];
    let line = 0;
    this.ctx.interactor.add({
      id: 'lsly-guide', kind: 'info', position: guidePos.clone(), radius: 4.5, needsFacing: false,
      label: () => '听讲解 · 烈士陵园园史',
      onActivate: () => {
        this.ctx.ui.toast(script[line % script.length], 'info', 6500);
        line += 1; this.guide?.select('back');
      },
    });

    this.ctx.ui.toast('烈士陵园 · 沿主轴直上可达纪念碑', 'ok', 4200);
  }

  /** 把落在陵园范围内的旧街景体块清掉（地标之后才生成的街区体块也能覆盖到）。 */
  private cleanLSLYOverlaps() {
    const park = (this as any).lslyParkRoot as THREE.Object3D | undefined;
    const box = (this as any).lslyParkBox as THREE.Box3 | undefined;
    if (!park || !box) return;
    const descendants = new Set<THREE.Object3D>();
    park.traverse((o) => descendants.add(o));
    const keep = /road|ground|pavement|sidewalk|kerb|grass|lawn|water|rail|track|lamp|tree|sky/i;
    const wp = new THREE.Vector3();
    const sz = new THREE.Vector3();
    const inPark = (x: number, z: number, pad = 8) =>
      x > box.min.x - pad && x < box.max.x + pad && z > box.min.z - pad && z < box.max.z + pad;
    const victims: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || descendants.has(m) || keep.test(m.name)) return;
      if ((m as THREE.InstancedMesh).isInstancedMesh) {
        const im = m as THREE.InstancedMesh;
        im.updateWorldMatrix(true, false);
        const mat4 = new THREE.Matrix4();
        let touched = false;
        for (let i = 0; i < im.count; i++) {
          im.getMatrixAt(i, mat4);
          wp.setFromMatrixPosition(mat4).applyMatrix4(im.matrixWorld);
          if (wp.y >= 0 && inPark(wp.x, wp.z)) { mat4.scale(new THREE.Vector3(0, 0, 0)); im.setMatrixAt(i, mat4); touched = true; }
        }
        if (touched) im.instanceMatrix.needsUpdate = true;
        return;
      }
      m.getWorldPosition(wp);
      if (!inPark(wp.x, wp.z)) return;
      const b = new THREE.Box3().setFromObject(m);
      if (b.min.y < -0.25) return;
      b.getSize(sz);
      // 只放过"又薄又大的地坪"，其余（含幕墙碎片、栏杆、招牌）一律清掉
      if (sz.y < 0.6 && (sz.x > 60 || sz.z > 60)) return;
      victims.push(m);
    });
    for (const v of victims) v.visible = false;
  }

  /** 地标通用材质调优：程序化地面贴图 + 双面（内表面）/法线，全部站共用。 */
  /**
   * 地标模型是缓存 GLTF 的 clone，材质默认**共享**。直接改颜色/贴图会污染缓存，
   * 同一个模型下次再用时已经变暗过一次（重复乘算）。这里先把材质克隆成场景私有，
   * 只在克隆体上调参数。
   */
  private isolateMaterials(root: THREE.Object3D) {
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (Array.isArray(m.material)) m.material = m.material.map((x) => x.clone());
      else if (m.material) m.material = m.material.clone();
    });
  }


  /**
   * 站厅（地下层）与车厢模板的构建。
   * 原来在 load() 里同步完成，占了进场前的最后一大段主线程；
   * 现在延后到「已可进入」之后的下一个任务里再做，玩家先在站台/街面落地。
   */
  private deferred: Promise<void> | null = null;
  private buildDeferred(ex: { ref?: string }) {
    if (this.deferred) return this.deferred;
    this.deferred = (async () => {
      try {
        const box = new THREE.Box3();
        this.concourse = new ConcourseScene(this.ctx, true);
        await this.concourse.load({ station: this.station, arrival: 'escalator', exitRef: ex.ref }, (_f) => {});
        const group = new THREE.Group(); this.concourseGroup = group;
        for (const child of [...this.concourse.scene.children]) group.add(child);
        await finishMetroInterior(group, this.ctx.engine.renderer, this.ctx.assets, 'platform');
        group.traverse((o) => {
          const m = o as THREE.Mesh; if (!m.isMesh || !m.geometry) return; m.geometry.computeBoundingBox(); const bb = m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld);
          const sx = bb.max.x - bb.min.x, sy = bb.max.y - bb.min.y;
          if (sx < 50 || sy < 2.5) return;
          const mat = (m.material as THREE.MeshStandardMaterial).clone();
          mat.onBeforeCompile = (shader) => {
            shader.vertexShader = 'varying vec3 vLocalPos;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLocalPos = position;');
            shader.fragmentShader = 'varying vec3 vLocalPos;\n' + shader.fragmentShader.replace('void main() {', 'void main() {\n  if (vLocalPos.x > -9.5 && vLocalPos.x < 3.5 && vLocalPos.y > 0.0 && vLocalPos.y < 3.5 && vLocalPos.z > -3.8 && vLocalPos.z < 3.8) discard;');
          };
          mat.needsUpdate = true; m.material = mat;
        });
        // 站厅合批：站厅由 ConcourseScene 逐个 mesh 建出来，直接进场会有三千多 draw call；
        // 扶梯踏步（贴图在动）、闸机门扇、NPC 必须保留，其余按材质合并。
        try {
          dedupeMaterials(group);
          const keepHall = (o: THREE.Object3D) => {
            if ((o as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh) return true;
            const n = o.name || '';
            return /step|escalator|door|gate|flap|psd|npc|human|figure|screen|sign|panel|beacon/i.test(n);
          };
          const { merged: hallBaked } = bakeStatic(group, keepHall);
          if (hallBaked.children.length) group.add(hallBaked);
          console.warn('[station] concourse-bake: 合并后', hallBaked.children.length, '个绘制');
        } catch (e) { swallow('station.concourseBake', e); }
        // 站厅与坡道对齐：原来站厅西边缘压在站台/坡道上方，heightAt 会判成站台高度，
        // 玩家在站厅地板上走两步就掉到地下。这里把整组右移到坡道顶端，并记录实际包围盒。
        {
          group.position.set(this.origin.x + 8, this.hallY, this.origin.z);
          group.updateMatrixWorld(true);
          group.traverse((o) => {
            const m = o as THREE.Mesh; if (!m.isMesh || !m.geometry) return;
            m.geometry.computeBoundingBox();
            const bb = m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld);
            box.expandByPoint(bb.min); box.expandByPoint(bb.max);
          });
          group.updateMatrixWorld(true);
          const hall = new THREE.Box3();
          group.traverse((o) => {
            const m = o as THREE.Mesh; if (!m.isMesh || !m.geometry) return;
            const bb = m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld);
            hall.expandByPoint(bb.min); hall.expandByPoint(bb.max);
          });
          (this as any).hallBox = { minX: hall.min.x, maxX: hall.max.x, minZ: hall.min.z, maxZ: hall.max.z };
          // 站厅地面补边：ConcourseScene 的地板比站厅包围盒小（东侧差 1.5m），
          // 下沉后缝隙里是黑色虚空，看起来就是"贴墙的黑边"。沿东/南北三条边补地板条。
          {
            const fm = new THREE.MeshStandardMaterial({ color: 0xb9b3a6, roughness: 0.95 });
            const y = this.hallY - 0.075, x0 = hall.min.x, x1 = hall.max.x, z0 = hall.min.z, z1 = hall.max.z;
            const east = group.position.x + 62;
            if (x1 > east) this.box(x1 - east, 0.14, z1 - z0, (east + x1) / 2, y, (z0 + z1) / 2, fm, false);   // 东边
            this.box(x1 - x0, 0.14, 1.6, (x0 + x1) / 2, y, z0 + 0.8, fm, false);                     // 北边
            this.box(x1 - x0, 0.14, 1.6, (x0 + x1) / 2, y, z1 - 0.8, fm, false);                     // 南边
          }
          // 站厅体量也是"建筑"：把与其相交的城市楼整栋隐藏，避免站厅与街区互相穿模
          this.blockBoxes.push(hall.clone().expandByScalar(2));
          // 站厅陈设：导视灯箱 / 闸机指示灯 / 地面安全线（纯自发光，不加光源）
          try {
            // 挂到站厅组上、用局部坐标：组本身已在 (origin.x+8, 0.45, origin.z)，
            // 这样无论组的偏移怎么调，陈设都跟着站厅走，不会飘到街上。
            dressHall(group, {
              name: this.stationName.zh, nameEn: this.stationName.en,
              floorY: 0,
              hall: { minX: 4, maxX: 58, minZ: -12, maxZ: 12 },
              exitDir: 1,
            });
          } catch (e) { swallow('station.hallDressing', e); }
          console.warn('[station] 站厅范围 x', Math.round(hall.min.x), '~', Math.round(hall.max.x), 'z', Math.round(hall.min.z), '~', Math.round(hall.max.z));
        }
        this.scene.add(group);
        const door = this.concourse.connectHall(group, this.collision, () => this.zone === 'station', () => this.enterStreet());
        if (door) { this.exitRef = door.ref; this.exitAt = door.position; }
        // 出口阶梯：站厅层 → 街面（方案 A 的"走上楼梯出站"）
        if (door && door.position) {
          this.scene.add(this.hallSteps);
          const ex0 = door.position.x + 0.6, run = 13, steps = 26;
          const stairM = new THREE.MeshStandardMaterial({ color: 0x9aa0a0, roughness: 0.82 });
          for (let i = 0; i < steps; i++) {
            const y = this.hallY + ((i + 1) / steps) * (0.18 - this.hallY);
            this.hallSteps.add(this.box(run / steps, 0.22, 6.4, ex0 + (i + 0.5) * (run / steps), y - 0.11, door.position.z, stairM, false));
          }
          for (const zz of [-3.5, 3.5]) {
            this.hallSteps.add(this.box(run, 3.4, 0.3, ex0 + run / 2, this.hallY + 1.7 + (0.18 - this.hallY) / 2, door.position.z + zz, stairM, false));
          }
          (this as any).hallStair = { x0: ex0, x1: ex0 + run, z: door.position.z, y0: this.hallY, y1: 0.18 };
          this.collision.cutRect(ex0 - 1, door.position.z - 4, ex0 + run + 1, door.position.z + 4, s => (s.y0 ?? 0) < 0 && (s.y1 ?? 0) > this.hallY);
        }
      } catch (e) { this.concourse = null; swallow('station.concourse', e); }
    })();
    return this.deferred;
  }

  private tuneLandmarkMaterials(root: THREE.Object3D) {
    this.isolateMaterials(root);
    const mk = (kind: 'pave' | 'grass') => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 256;
      const g = cv.getContext('2d')!;
      if (kind === 'pave') {
        g.fillStyle = '#d6d3cc'; g.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 2600; i++) {
          const v = 190 + ((Math.random() * 46) | 0);
          g.fillStyle = 'rgba(' + v + ',' + (v - 2) + ',' + (v - 7) + ',0.3)';
          g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
        }
        g.strokeStyle = 'rgba(96,92,86,0.7)'; g.lineWidth = 6;
        for (let i = 0; i <= 4; i++) {
          const p = i * 64;
          g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 256); g.stroke();
          g.beginPath(); g.moveTo(0, p); g.lineTo(256, p); g.stroke();
        }
      } else {
        g.fillStyle = '#8a9c58'; g.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 4200; i++) {
          const r = 88 + ((Math.random() * 46) | 0), gr = 116 + ((Math.random() * 52) | 0), b = 58 + ((Math.random() * 36) | 0);
          g.fillStyle = 'rgba(' + r + ',' + gr + ',' + b + ',0.3)';
          g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
        }
      }
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(60, 60); t.anisotropy = this.ctx.engine.maxAnisotropy;
      t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
      return t;
    };
    const pave = mk('pave'), grass = mk('grass');
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      for (const raw of (Array.isArray(m.material) ? m.material : [m.material])) {
        const mat = raw as THREE.MeshStandardMaterial;
        if (!mat || mat.userData.__tuned) continue;
        mat.userData.__tuned = true;
        const n = (mat.name || '').toLowerCase();
        if (/pave|stone|concrete|ground|floor/.test(n)) {
          mat.map = pave; if (mat.color) mat.color.multiplyScalar(0.98);
        } else if (/grass|lawn|leaf|foliage|tree/.test(n)) {
          mat.map = grass;
        }
        mat.side = THREE.DoubleSide;
        mat.roughness = Math.max(mat.roughness ?? 0.9, 0.9);
        mat.needsUpdate = true;
      }
    });
  }

  /** 记录已参观的洋楼（localStorage 持久化），返回已参观数量 */
  private markYlSeen(key: 'A' | 'B'): number {
    let set: Set<string>;
    try {
      const raw = localStorage.getItem('gzl1.yl.seen');
      set = new Set<string>(raw ? (JSON.parse(raw) as string[]) : []);
    } catch { set = new Set<string>(); }
    set.add(key);
    try { localStorage.setItem('gzl1.yl.seen', JSON.stringify([...set])); } catch { /* 无痕模式 */ }
    return set.size;
  }

  /** 东山洋楼 A/B 的讲解词（按 E 轮换） */
  static YL_LINES = YL_LINES;

  /** 各地标的历史讲解词（讲解员 NPC 用） */
  private static readonly GUIDE_LINES: Record<string, string[]> = {
    CJC: [
      '讲解员：陈家祠建于清光绪二十年（1894），由广东七十二县陈姓宗族合建，是岭南宗祠建筑的集大成者。',
      '讲解员：整座建筑以“三进三路九堂两厢”布局，十九座单体建筑用青云巷相连，廊庑贯通。',
      '讲解员：屋脊上的灰塑与陶塑是最大看点，题材从三国演义到岭南花鸟，全长逾千米。',
      '讲解员：民间又叫它“陈氏书院”，清末这里曾为陈姓子弟赴考提供落脚与资助。',
    ],
    XMK: [
      '讲解员：光孝寺是岭南现存最古老的寺院之一，始建于东晋，有“岭南第一古刹”之称。',
      '讲解员：六祖慧能在此落发受戒，寺内瘗发塔即为纪念此事而建。',
      '讲解员：现存的东、西铁塔铸于南汉，是中国现存最早的大型铁铸佛塔。',
      '讲解员：寺院坐北朝南，中轴线上依次为山门、天王殿、大雄宝殿与瘗发塔。',
    ],
    DSK: [
      '讲解员：东山口一带是广州近代侨居建筑最集中的区域，红砖洋楼与麻石街巷交错。',
      '讲解员：清末民初，华侨与教会在此建宅办学，形成了独特的“东山洋楼”风貌。',
      '讲解员：楼群多为两三层砖木结构，前有庭院、后有花园，仿西式柱廊配岭南趟栊门。',
      '讲解员：沿新河浦一带至今保存数百栋历史建筑，是广州的近现代城市记忆。',
    ],
    TYXL: [
      '讲解员：天环广场（Parc Central）位于天河路商圈核心，2016 年开业，是广州新一代的商业地标。',
      '讲解员：它最醒目的是两片流线型玻璃穹顶，形似双鱼，覆盖着整条室内商业街。',
      '讲解员：中央是下沉式广场，与地面层的屋顶花园上下贯通，逛街时能一路看到天空。',
      '讲解员：体育西路站是 1 号线与 3 号线的换乘站，从这里出站即是天河路商圈。',
    ],
    LSLY: [
      '讲解员：1954 年，广州市政府为纪念 1927 年广州起义牺牲的烈士，在此兴建烈士陵园。',
      '讲解员：园正中 46m 的方尖碑是广州起义纪念碑，碑身逐层收分，取“枪杆子里面出政权”之意。',
      '讲解员：西侧纪念堂陈列烈士遗物；东侧圆形纪念堂以环形柱廊环抱草顶穹窿，寓意生生不息。',
      '讲解员：每年清明，市民沿着这条中轴线献花，从石牌楼一路走到碑前。',
    ],
    XL: [
      '讲解员：西塱一带曾是广州钢铁厂的厂区，高炉与铁轨是这座城市的工业记忆。',
      '讲解员：广钢 1958 年点火，2013 年停产搬迁，厂区如今转型为工业遗址公园。',
      '讲解员：保留的高炉、通廊与铁轨被改造成观景平台与步道。',
      '讲解员：西塱站是 1 号线与广佛线的换乘站，也是这段工业记忆的入口。',
    ],
  };

  /** 在地标前放一位讲解员，按 E 轮播本站历史。 */
  private indoorReturn: THREE.Vector3 | null = null;
  private landmarkDoor: THREE.Vector3 | null = null;
  private guideAt: THREE.Vector3 | null = null;
  private templeDoor?: import('../core/Collision').Seg;
  private guidePlaced = false;
  private placeLandmarkGuide() {
    // 同一站会在多处调用（分支收尾 + landmarkAt 赋值后），必须幂等：
    // 否则同一个坐标会叠出两个完全重合的讲解员，交互 id 也重复
    if (this.guidePlaced || this.station === 'TYXL' || this.station === 'LSLY') return;
    const at = this.landmarkAt;
    if (!at) return;
    const lines = StationWorld.GUIDE_LINES[this.station] ?? [];
    if (!lines.length) return;
    if (this.yanglouA) this.guideAt = new THREE.Vector3(this.yanglouA.x + 1.5, 0.18, this.yanglouA.z);
    if (this.station === 'CJC') this.guideAt = new THREE.Vector3(this.cjcSite.x + 2, 1, this.cjcSite.y + 21);
    if (this.station === 'XL') this.guideAt = new THREE.Vector3(at.x + 2, 0.18, at.z - 12);
    const { x: gx, y: gy, z: gz } = this.guideAt ?? at;
    const npc = new Character(outfitFor('tourist', 900 + this.station.length * 37), 7);
    npc.position.set(gx, gy, gz);
    npc.rotation.y = Math.PI * 0.75;
    npc.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    this.guidePlaced = true;
    this.collision.addDisc(gx, gz, 0.45, gy, gy + 1.8);
    this.scene.add(npc);
    let line = 0;
    this.ctx.interactor.add({
      id: 'landmark-guide', kind: 'info',
      position: new THREE.Vector3(gx, gy + 0.9, gz), radius: 4.5, needsFacing: false,
      label: () => '听讲解 · ' + (this.landmarkSpec?.name ?? '本站历史'),
      onActivate: () => {
        this.ctx.ui.toast(lines[line % lines.length], 'info', 6500);
        line += 1; this.guide?.select('back');
      },
    });
  }

  // A single camera-height blend approximates denser air at street level.
  // During the walk out of the station, the haze and exposure adapt together.
  private updateAtmosphere(dt: number) {
    const outside = this.zone === 'street';
    const target = outside ? LIGHT.exposure : this.trainLook ? 0.91 : 0.89;
    const exposure = THREE.MathUtils.damp(this.exposure, target, 3, dt);
    if (Math.abs(target - this.exposure) > 0.001) {
      this.exposure = exposure;
      this.ctx.engine.setExposure(exposure);
    }

    this.exteriorBlend = THREE.MathUtils.damp(this.exteriorBlend, outside ? 1 : 0, 2.6, dt);
    for (const [light, intensity] of this.surfaceFills)
      light.intensity = light instanceof THREE.AmbientLight ? 0 : Math.min(intensity, 0.08) * this.exteriorBlend;
    this.streetSky.hemi.intensity = this.streetSky.opts.hemiIntensity * this.exteriorBlend;
    this.streetSky.sun.intensity = this.streetSky.opts.sunIntensity * this.exteriorBlend;
    this.scene.environmentIntensity = this.streetSky.opts.envIntensity * this.exteriorBlend;
    if (this.stationKey) this.stationKey.intensity = (this.trainLook ? 0.22 : 0.83) * (1 - this.exteriorBlend);
    const player = this.ctx.player.position;
    if (this.wetHall) {
      this.wetHall.visible = this.ctx.engine.quality !== 'low' && !this.trainLook &&
        Math.abs(player.y - this.hallY) < 0.75 && Math.abs(player.x - this.wetHall.position.x) < 19 &&
        Math.abs(player.z - this.wetHall.position.z) < 11;
    }
    if (this.wetPlatform) {
      this.wetPlatform.visible = this.ctx.engine.quality !== 'low' && !this.trainLook &&
        player.y < this.deckY + 0.7 && Math.abs(player.x - this.wetPlatform.position.x) < 15 &&
        Math.abs(player.z - this.wetPlatform.position.z) < 7;
    }
    if (this.scene.fog instanceof THREE.FogExp2) {
      const eyeHeight = this.ctx.engine.camera.position.y;
      const streetHaze = (this.station === 'TYXL' ? .0016 : .0024) + 0.0025 * Math.exp(-Math.max(0, eyeHeight) / 28);
      this.scene.fog.density = THREE.MathUtils.lerp(0.005, streetHaze, this.exteriorBlend);
      this.scene.fog.color.copy(this.undergroundFog).lerp(this.streetSky.sun.color, 0.04 * this.exteriorBlend);
      this.scene.fog.color.lerp(this.exteriorFog, this.exteriorBlend);
    }
  }

  private applyStationLook() {
    const { engine } = this.ctx;
    engine.setCityPost(true);
    engine.setGrade({
      saturation: 0.98, contrast: 1.10, vignette: 0.115, grain: 0.017,
      tint: [1, 1, 1], shadowTint: [0.94, 0.98, 1.04], highlightTint: [1.035, 1.015, 0.98],
    });
    engine.setLook({ toneMapping: THREE.ACESFilmicToneMapping, exposure: this.exposure,
      bloom: { strength: 0.065, radius: 0.35, threshold: 1.45 } });
  }

  enter() {
    (window as any).__gzl1Station = this.station;
    (window as any).__gzl1Probe = (x: number, y: number, z: number, dx: number, dy: number, dz: number) => {
      const rc = new THREE.Raycaster(new THREE.Vector3(x, y, z), new THREE.Vector3(dx, dy, dz).normalize(), 0, 400);
      const list: THREE.Object3D[] = [];
      this.scene.traverse((o) => { if ((o as any).isMesh && (o as any).material && !(o as any).isSprite) list.push(o); });
      const hits = rc.intersectObjects(list, false).slice(0, 8);
      return hits.map((h) => {
        const ob = h.object as THREE.Mesh;
        ob.geometry.computeBoundingBox();
        const bb = ob.geometry.boundingBox!.clone().applyMatrix4(ob.matrixWorld);
        return ({
        n: (h.object.name || '?').slice(0, 28),
        mat: (Array.isArray((h.object as THREE.Mesh).material) ? ((h.object as THREE.Mesh).material as THREE.Material[])[0] : ((h.object as THREE.Mesh).material as THREE.Material))?.name || '?',
        d: +h.distance.toFixed(1),
        p: h.point.toArray().map((v) => +v.toFixed(1)),
        box: [[+bb.min.x.toFixed(0), +bb.min.y.toFixed(1), +bb.min.z.toFixed(0)], [+bb.max.x.toFixed(0), +bb.max.y.toFixed(1), +bb.max.z.toFixed(0)]],
        }); });
    };
    for (const it of this.ctx.interactor.all()) this.activeInteractor.add(it);
    this.ctx.interactor = this.activeInteractor;
    this.ctx.player.heightAt = () => this.deckY;
    this.ctx.player.ceilingAt = (x, z, y) => this.ceilingAt(x, z, y);
    const { player, ui, engine, input, interactor } = this.ctx;
    // 地标"进门"交互：走到门前按 E 直接进院（补齐"门是假的"体验）
    if (this.landmarkAt && this.guideAt) {
      const guide = this.guideAt;
      const door = this.landmarkDoor ??= this.landmarkAt.clone();
      const mall = (this as any).tianhe;
      if (mall) door.set(mall.x, 0.18, mall.z + 82);
      if (this.station === 'CJC') door.copy(this.cjcGate).add(new THREE.Vector3(0,0,2));
      if (this.yanglouA) door.set(this.yanglouA.x, 0.18, this.yanglouA.z + this.yanglouA.hd + 1.6);
      const visit = (target: THREE.Vector3, inside: boolean) => {
        for (let i = 0; i < 12; i++) {
          const angle = i * Math.PI / 6;
          const p = target.clone();
          p.x += 1.75 * Math.sin(angle);
          p.z += 1.75 * Math.cos(angle);
          p.y = player.heightAt(p.x, p.z, target.y);
          if (Math.abs(p.y - target.y) > 1.2 || this.collision.resolve(p, 0.42)) continue;
          if (inside) {
            // Pick an exit on the landing side of the guide, never through the guide or an exhibit.
            const dx = Math.sin(angle), dz = Math.cos(angle);
            exit.copy(p);
            for (let j = 0; j < 12; j++) {
              const a = angle + Math.ceil(j / 2) * (j % 2 ? 1 : -1) * Math.PI / 6;
              const x = p.x + Math.sin(a) * 1.25, z = p.z + Math.cos(a) * 1.25;
              if ((x-p.x)*dx + (z-p.z)*dz < -0.01 || this.collision.crosses(p.x,p.z,x,z,0.36,p.y)) continue;
              exit.set(x,p.y,z);
              break;
            }
          }
          this.indoorReturn = inside ? exit : null;
          this.setGuideGoals();
          player.teleport(p.x, p.z, inside ? angle : Math.atan2(p.x - stationDoor.x, p.z - stationDoor.z), 0);
          player.position.y = p.y;
          player.syncView();
          if (inside) this.ctx.ui.toast(this.station === 'TYXL' ? '靠近店员选购非遗商品' : '靠近讲解员听讲解', 'info', 2400);
          else this.guide?.select('back');
          return;
        }
        ui.toast('前方有障碍，请从入口步行通过');
      };
      interactor.add({ id: 'enter-landmark', kind: 'door', position: door, radius: 4.5, needsFacing: false,
        enabled: () => this.zone === 'street',
        label: () => '进入 · ' + (this.landmarkSpec?.name ?? '地标'), onActivate: () => visit(guide, true) });
      const exit = guide.clone();
      exit.z += 3.6;
      interactor.add({ id: 'leave-landmark', kind: 'door', position: exit, radius: 4.4, needsFacing: false,
        enabled: () => this.zone === 'street' && (player.position.distanceTo(guide) > 2.25 || (this.indoorReturn !== null && player.position.distanceTo(exit) < 0.52 && player.position.distanceTo(guide) > 1.85)), label: () => '返回地标门前', onActivate: () => visit(door, false) });
    }
    if (this.landmarkAt && this.landmarkSpec) {
      interactor.add({ id: 'landmark', kind: 'info', position: this.landmarkAt, radius: 5.0, needsFacing: false, label: () => this.station === 'XL' ? '参观 · 广钢遗址（可直接走入厂区）' : `参观 · ${this.landmarkSpec!.name}`, onActivate: () => ui.toast(this.landmarkSpec!.name + ' · ' + this.landmarkSpec!.info, 'ok', 5200) });
    }
    const backAt = (this as any).xmkBackAt as THREE.Vector3 | undefined;
    const stationDoor = this.metroAt ?? new THREE.Vector3(this.origin.x + 73, 0.18, this.origin.z);
    for (const [i, at] of [stationDoor, backAt].entries()) {
      if (at) interactor.add({ id: 'metro-entrance-' + i, kind: 'door', position: at, radius: 4,
        enabled: () => this.zone === 'street', needsFacing: false, label: () => '进站 · ' + this.shortName,
        onActivate: () => this.returnToHall() });
    }
    this.guide = new Guide({ ui, scene: this.scene, player, input, grid: this.streetGrid,
      floorY: (x, z, y) => player.heightAt(x, z, y), arrows: { size: 0.6, step: 2.2, count: 18 } });
    this.guide.setGoals([]);
    const arrival = this.stationParams.handoff;
    const arriving = this.services.find(service => service.dir === this.stationParams.direction);
    if (arrival && arriving) {
      const carried = takeCar();
      if (!carried) throw new Error('进站交接缺少原列车');
      arriving.receive(carried, arrival);
      this.trainLook = true;
      engine.setCityPost(false);
      engine.setLook(DEFAULT_LOOK);
      for (const e of this.stationLights) e.l.intensity = e.i * 0.18;
    }
    player.collision = this.collision; player.bounds = null; player.opts.eyeHeight = 1.6;
    this.prevWalk = player.opts.walkSpeed; this.prevRun = player.opts.runSpeed; this.prevEye = player.opts.eyeHeight;
    player.opts.walkSpeed = 3.0; player.opts.runSpeed = 6.0; (player as any).maxStep = Math.max((player as any).maxStep ?? 0.55, 0.75); player.heightAt = (px, pz, py) => {
      {
        const st = (this as any).hallStair as { x0: number; x1: number; z: number; y0: number; y1: number } | undefined;
        if (this.zone === 'station' && st && Math.abs(pz - st.z) < 3.4 && px >= st.x0 - 0.4 && px <= st.x1 + 0.4) {
          const t = Math.min(1, Math.max(0, (px - st.x0) / (st.x1 - st.x0)));
          const stairH = st.y0 + (st.y1 - st.y0) * t;
          // 站在街面（比梯面高 1.2m 以上）时不吃阶梯高度，否则会掉进梯井
          if (typeof py === 'number' && py > stairH + 1.2) { /* fallthrough */ } else return stairH;
        }
      }
      if (Math.abs(pz - this.origin.z) <= 2.2 && px >= this.origin.x && px <= this.origin.x + 11 && (py ?? 0) < -0.5)
        return this.deckY + (this.hallY - this.deckY) * (px - this.origin.x) / 11;
      // 终点站（同场景行驶）：楼梯段插值 + 站台平层（M2）
      {
        const jeD = (this as any).journeyExit as { x: number; dir: 1 | -1 } | undefined;
        if (jeD && Math.abs(pz - this.origin.z) < 2.4) {
          const td = ((px - (jeD.x - jeD.dir * 22)) * jeD.dir) / 22;
          if (td >= 0 && td <= 1) return this.deckY + (0.45 - this.deckY) * td;
        }
        {
          const dh = this.destHallBox;
          if (dh && px > dh.minX && px < dh.maxX && pz > dh.minZ && pz < dh.maxZ) return this.hallY + 0.47;
        }
        if (false) {
        }
        const jbD = (this as any).journeyBox as { minX: number; maxX: number; minZ: number; maxZ: number } | undefined;
        if (jbD && px > jbD.minX && px < jbD.maxX && pz > jbD.minZ && pz < jbD.maxZ) return this.deckY;
      }
      if ((py ?? 0) < -2 && (this.services.some(service => service.occupied) || (px < this.origin.x && px > this.origin.x - 147 && Math.abs(pz - this.origin.z) < 9))) return this.deckY;
      const pads = (this as any).xmkPads as Array<{ x: number; z: number; hw: number; hd: number; y: number }> | undefined;
      if (pads) {
        const RAMP = 1.4, BASE = 0.18;
        const curY = typeof py === 'number' ? py : 0.18;
        let best = -1;
        for (const p of pads) {
          const dx = Math.max(0, Math.abs(px - p.x) - p.hw);
          const dz = Math.max(0, Math.abs(pz - p.z) - p.hd);
          const d = Math.sqrt(dx * dx + dz * dz);
          if (d >= RAMP) continue;
          // 只认与当前楼层同一层的台面，否则在地下站台也会被拉到地面（西门口站台跳跃 bug）
          if (Math.abs(p.y - curY) > 2.5) continue;
          const t = 1 - d / RAMP;
          const y = BASE + (p.y - BASE) * t;
          if (y > best) best = y;
        }
        if (best > 0) return best;
      }
      // 天环广场：舱体楼层 + 扶梯坡道
      {
        const th = (this as any).tianhe as
          | { x: number; z: number; pods: { cx: number; cy: number; rx: number; ry: number; a: number }[];
              esc: { cx: number; cy: number; a: number; z0: number; z1: number }[] }
          | undefined;
        if (th) {
          const lxp = px - th.x, lzp = pz - th.z;
          for (const p of th.pods) {
            const dx2 = lxp - p.cx, dz2 = lzp - p.cy;
            const ca = Math.cos(-p.a), sa = Math.sin(-p.a);
            const lx2 = dx2 * ca - dz2 * sa, lz2 = dx2 * sa + dz2 * ca;
            if ((lx2 / p.rx) ** 2 + (lz2 / p.ry) ** 2 <= 1.0) {
              for (const e of th.esc) {
                if (Math.abs(e.cx - p.cx) > 0.01 || Math.abs(e.cy - p.cy) > 0.01) continue;
                const ex = lxp - e.cx, ez2 = lzp - e.cy;
                const ea = Math.cos(-e.a), eb = Math.sin(-e.a);
                const exx = ex * ea - ez2 * eb, ezz = ex * eb + ez2 * ea;
                if (Math.abs(ezz) < 1.3 && Math.abs(exx) < 4.3) {
                  const t = Math.min(1, Math.max(0, (exx + 4.2) / 8.4));
                  return 0.18 + (e.z0 + (e.z1 - e.z0) * t) * 1.35;
                }
              }
              const cur = typeof py === 'number' ? py : 0.18;
              let best = 0.18;
              for (const f of [0, 5.94, 11.88]) if (0.18 + f <= cur + 0.8) best = Math.max(best, 0.18 + f);
              return best;
            }
          }
        }
      }
      // 东山洋楼 A：室内多层 + 楼梯坡道
      {
        const ylb = (this as any).yanglouB as
          | { x: number; z: number; hw: number; hd: number; floors: number[]; stair: { x0: number; x1: number; z0: number; z1: number; top: number } }
          | undefined;
        if (ylb && Math.abs(px - ylb.x) < ylb.hw && Math.abs(pz - ylb.z) < ylb.hd) {
          const st2 = (ylb as any).stair2 as { x0: number; x1: number; z0: number; z1: number; base: number; top: number } | undefined;
          if (st2 && px > st2.x0 && px < st2.x1 && pz > st2.z0 && pz < st2.z1) {
            const t2 = Math.min(1, Math.max(0, (st2.z1 - pz) / (st2.z1 - st2.z0)));
            return st2.base + (st2.top - st2.base) * t2;
          }
          const st = ylb.stair;
          if (px > st.x0 && px < st.x1 && pz > st.z0 && pz < st.z1) {
            const t = Math.min(1, Math.max(0, (st.z1 - pz) / (st.z1 - st.z0)));
            return 0.18 + (st.top - 0.18) * t;
          }
          const cur2 = typeof py === 'number' ? py : 0.18;
          let best2 = 0.18;
          for (const fy of ylb.floors) if (fy <= cur2 + 0.75 && fy > best2) best2 = fy;
          return best2;
        }
        const yl = (this as any).yanglouA as
          | { x: number; z: number; hw: number; hd: number; floors: number[]; stair: { x0: number; x1: number; z0: number; z1: number; top: number } }
          | undefined;
        if (yl && Math.abs(px - yl.x) < yl.hw && Math.abs(pz - yl.z) < yl.hd) {
          const st = yl.stair;
          if (px > st.x0 && px < st.x1 && pz > st.z0 && pz < st.z1) {
            const t = Math.min(1, Math.max(0, (st.z1 - pz) / (st.z1 - st.z0)));
            return 0.18 + (st.top - 0.18) * t;
          }
          const cur = typeof py === 'number' ? py : 0.18;
          let best = 0.18;
          for (const fy of yl.floors) if (fy <= cur + 0.75 && fy > best) best = fy;
          return best;
        }
      }
      // 只有陈家祠有 1:1 宗祠场地；其它站不能跑到这里（否则会拿到 0.2 的兜底值）
      const terrace = this.station === 'CJC' ? this.cjcGround(px, pz) : null;
      if (terrace !== null) return terrace;
      if (this.zone === 'street') return 0.18;
      // 车内：高度固定为车厢地板（到站后玩家在车里，不能被他上方的站厅楼板"吸"上去）
      // 站体三块区域，按**玩家所在高度**判定，避免上下两层互相抢：
      //   1) 站厅层（站厅包围盒内、且人已在 0.45 附近）→ 站厅地板
      //   2) 站体矩形内（人在站台深度）→ 站台标高
      //   3) 站台与站厅之间 → 坡道
      //   4) 其余 → 地面 0.18
      const je = (this as any).journeyExit as { x: number; dir: 1 | -1 } | undefined;
      if (je && Math.abs(pz - this.origin.z) < 2.2) {
        const t = ((px - (je.x - je.dir * 22)) * je.dir) / 22;
        if (t >= 0 && t <= 1) return this.deckY + (this.hallY - this.deckY) * t;
      } else if (je && Math.abs(px - (je.x - je.dir * 6)) < 20) {
      }
      const jb = (this as any).journeyBox as { minX: number; maxX: number; minZ: number; maxZ: number } | undefined;
      if (jb && px > jb.minX && px < jb.maxX && pz > jb.minZ && pz < jb.maxZ) return this.deckY;
      const dx = px - this.origin.x;
      const sb = (this as any).stationBox as { minX: number; maxX: number; minZ: number; maxZ: number } | undefined;
      const hallY = this.groundStation ? 0.15 : this.hallY;
      const hall = (this as any).hallBox as { minX: number; maxX: number; minZ: number; maxZ: number } | undefined;
      const py2 = typeof py === 'number' ? py : hallY;
      const onHallLevel = py2 > hallY - 1.2 && py2 < hallY + 4.0;
      if (hall && onHallLevel && px > hall.minX - 1 && px < hall.maxX + 1 && pz > hall.minZ - 1 && pz < hall.maxZ + 1) {
        return hallY;                       // 站在站厅地板上：整块都是实的
      }
      if (sb && py2 < this.deckY + 4.5 && px > sb.minX - 1 && px < sb.maxX + 1 && pz > sb.minZ - 1 && pz < sb.maxZ + 1) return this.deckY;
      const sbEast = sb ? sb.maxX : this.origin.x - 40;
      const rampEnd = sbEast + 14;   // 固定 14m 坡道；站厅包围盒可能比坡道更靠西，不能拿它当坡道终点（会把坡道压成 2m 的陡壁）
      if (rampEnd - sbEast > 1 && py2 < this.deckY + 6.0 && px >= sbEast && px < rampEnd && Math.abs(pz - this.origin.z) < 16) {
        const t = Math.min(1, Math.max(0, (px - sbEast) / (rampEnd - sbEast)));
        return this.deckY + (hallY - this.deckY) * t;
      }
      return 0.18;
    };
    const sp = this.stationParams as any;
    if (sp.start === 'street' && this.metroAt) {
      const angled=this.station==='DSK';
      player.teleport(this.metroAt.x+(angled?2.2:0), this.metroAt.z + this.metroFacing * (angled?15.1:14.5),
        angled?.208:this.metroFacing > 0 ? 0 : Math.PI, angled?.058:this.station==='XL'?0:.024);
      player.position.y = 0.18;
    }
    else if (sp.start === 'street') { if (this.station === 'XL' && this.landmarkAt) { player.teleport(this.landmarkAt.x, this.origin.z - 2, 0, 0); } else if (this.station === 'CJC' && this.landmarkAt) { player.teleport(this.landmarkAt.x, this.origin.z - 12, 0, 0); } else { player.teleport(this.origin.x + 75, this.origin.z, -Math.PI / 2, 0); } player.position.y = 0.18; this.zone = 'street'; this.setGuideGoals(); }
    else if (!arrival) { player.teleport(this.origin.x - 18, this.origin.z, -Math.PI / 2, 0); player.position.y = this.deckY; }
    (window as any).__gzl1CarDebug = () => {
      const car = (this.services.find(s => s.occupied) ?? this.services[0])?.car;
      const pl = this.ctx.player.position;
      const info: any = { scene: this.station, player: [+pl.x.toFixed(1), +pl.y.toFixed(2), +pl.z.toFixed(1)], trainZ: car?.position.z, deckY: this.deckY };
      if (car) {
        car.updateMatrixWorld(true);
        const b = new THREE.Box3().setFromObject(car);
        info.car = { uuid: car.uuid.slice(0, 8), pos: [+car.position.x.toFixed(1), +car.position.y.toFixed(2), +car.position.z.toFixed(1)],
          box: [[+b.min.x.toFixed(1), +b.min.y.toFixed(1), +b.min.z.toFixed(1)], [+b.max.x.toFixed(1), +b.max.y.toFixed(1), +b.max.z.toFixed(1)]],
          inside: pl.x > b.min.x && pl.x < b.max.x && pl.z > b.min.z && pl.z < b.max.z, visible: car.visible };
      }
      return info;
    };
    this.zone = sp.start === 'street' ? 'street' : 'station';
    ui.showHud(true, 'walk'); ui.root.classList.add('commuting'); this.setZone();
    this.ctx.store.setLocation({ scene: this.zone === 'street' ? 'city' : 'platform', station: this.station });
    ui.toast(this.stationName.zh + ' · 站台 → 站厅 → 出站', 'info', 5000);
    this.exteriorBlend = this.zone === 'street' ? 1 : 0;
    this.exposure = this.zone === 'street' ? LIGHT.exposure : this.trainLook ? 0.91 : 0.89;
    if (!this.trainLook) this.applyStationLook();
    else engine.setExposure(this.exposure);
    // Landmark interiors share this scene. Their hemisphere lights also reach underground.
    this.scene.traverse(light => {
      if ((light instanceof THREE.HemisphereLight || light instanceof THREE.AmbientLight) &&
          light !== this.streetSky.hemi && !this.surfaceFills.has(light)) {
        this.surfaceFills.set(light, light.intensity);
      }
    });
    this.updateAtmosphere(0);
    // 扶梯：上行 / 下行两个独立交互点（不再用"切换方向"，避免只看到上行）
    {
      this.ctx.interactor.add({
        id: 'escalator-up', kind: 'generic',
        position: new THREE.Vector3(this.origin.x - 1, this.deckY, this.origin.z), radius: 4.2,
        enabled: () => !this.ride && player.position.y < -5 && Math.abs(player.position.z - this.origin.z) < 2.2, label: () => '乘扶梯上行 · 到站厅', onActivate: () => this.startEscalator(false),
      });
      this.ctx.interactor.add({
        id: 'escalator-down', kind: 'generic',
        position: new THREE.Vector3(this.origin.x + 13.0, this.hallY, this.origin.z), radius: 4.2,
        enabled: () => !this.ride && Math.abs(player.position.y - this.hallY) < 0.45 && Math.abs(player.position.z - this.origin.z) < 2.2, label: () => '乘扶梯下行 · 到站台', onActivate: () => this.startEscalator(true),
      });
    }
    this.state = 'ready';
  }

  private startEscalator(down: boolean) {
    if (this.ride || this.zone !== 'station') return;
    this.escalatorDir = down ? -1 : 1;
    this.ride = {
      from: this.ctx.player.position.clone(),
      to: new THREE.Vector3(this.origin.x + (down ? -1 : 13), down ? this.deckY : this.hallY, this.origin.z),
      t: 0, down,
    };
    this.ctx.ui.toast(down ? '扶梯下行中…' : '扶梯上行中…', 'info', 1600);
  }

  /** Food, craft and local history counters use the same order as the walking guide. */
  private addStalls(ex: number, ez: number, front: number) {
    const shops = this.stData?.shops ?? [];
    const restaurant = shops.find((s) => s.kind === 'restaurant');
    const store = shops.find((s) => s.kind === 'shop' || s.kind === 'mall' || s.kind === 'temple');
    const history = shops.find(s => s.id.endsWith('-history'));
    const picks = [restaurant, store, history].filter(Boolean) as Shop[];
    picks.forEach((shop, i) => {
      const x = ex + 50 + i * 11;
      const z = ez + front - 2.5;
      this.makeStall(shop, x, z, i === 0 ? 'restaurant' : 'shop');
    });
  }

  private makeStall(shop: Shop, x: number, z: number, kind: 'restaurant' | 'shop') {
    const scene = this.scene;
    const g = new THREE.Group(); g.position.set(x, 0.18, z); g.rotation.y = Math.PI; scene.add(g);
    const wood = new THREE.MeshStandardMaterial({ color: 0x70452f, roughness: 0.8 });
    const cream = new THREE.MeshStandardMaterial({ color: 0xe5d7bd, roughness: 0.85 });
    const green = new THREE.MeshStandardMaterial({ color: 0x3f5c46, roughness: 0.8 });
    const red = new THREE.MeshStandardMaterial({ color: 0x9b3429, roughness: 0.8 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xb89552, roughness: 0.45, metalness: 0.3 });
    const counter = new THREE.Mesh(new THREE.BoxGeometry(5.4, 1.05, 1.1), wood); counter.position.set(0, 0.55, 0); counter.castShadow = true; g.add(counter);
    const top = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.12, 1.4), cream); top.position.set(0, 1.1, 0); g.add(top);
    const back = new THREE.Mesh(new THREE.BoxGeometry(5.8, 2.9, 0.18), wood); back.position.set(0, 1.65, -0.9); g.add(back);
    for (const sx of [-2.75, 2.75]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.8, 0.18), wood); p.position.set(sx, 1.6, 0.35); g.add(p); }
    const awning = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.16, 2.2), kind === 'restaurant' ? red : green); awning.position.set(0, 3.15, 0.35); awning.rotation.x = -0.12; g.add(awning);
    for (let i = 0; i < 9; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.06), i % 2 ? cream : brass); s.position.set(-2.4 + i * 0.6, 3.05, 1.3); g.add(s); }
    const isHistory = shop.id.endsWith('-history');
    const title = textBoard(
      [{ text: L(shop.name), size: 64, color: '#f4ead2', weight: 700 }, { text: kind === 'restaurant' ? '本地美食 · LOCAL FOOD' : isHistory ? '人文历史 · LOCAL HISTORY' : '非遗体验 · HERITAGE CRAFT', size: 26, color: '#d8c8a5' }],
      1024, 230, kind === 'restaurant' ? '#6f3027' : '#2f4c3b',
    );
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 1.1), new THREE.MeshStandardMaterial({ map: title, roughness: 0.6 }));
    sign.position.set(0, 2.55, 0.8); g.add(sign);
    if (kind === 'restaurant') {
      for (let i = -1; i <= 1; i++) { const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.14, 14), cream); bowl.position.set(i * 1.2, 1.2, 0.2); g.add(bowl); const soup = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 14), new THREE.MeshStandardMaterial({ color: 0xc98d4d, roughness: 0.7 })); soup.position.set(i * 1.2, 1.28, 0.2); g.add(soup); }
      for (const sx of [-2.0, 2.0]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), red); l.scale.y = 1.2; l.position.set(sx, 2.3, 0.7); g.add(l); }
    } else {
      for (let i = 0; i < 4; i++) { const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.4, 0.4), i % 2 ? brass : cream); box.position.set(-1.8 + i * 1.2, 1.35, 0.15); g.add(box); }
    }
    const role = kind === 'restaurant' ? 'waiter' : 'owner';
    const owner = new Character(outfitFor(role as any, 71 + (this.station.length % 7) + (kind === 'restaurant' ? 0 : 3)), 7);
    owner.position.set(x, 0.18, z - 1.35); owner.rotation.y = Math.PI; owner.activity = 'talk';
    this.collision.addDisc(x, z - 1.35, 0.42, 0, 2);
    owner.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    scene.add(owner); this.people.push(owner);
    const at = new THREE.Vector3(x, 0.18, z - 2.7);
    this.ctx.interactor.add({
      id: 'stall-' + shop.id, kind: 'shop', position: at, radius: 3.2, needsFacing: false,
      label: () => kind === 'restaurant' ? '和店主聊聊 · 点单' : isHistory ? '翻阅本站图志' : '和店主聊聊 · 非遗手作',
      enabled: () => Math.abs(this.ctx.player.position.y - at.y) < 2,
      onActivate: () => {
        if (isHistory && this.stData) openInfo(this.ctx.ui, { station: this.stData, point: this.stData.story, image: '/districts/' + this.station + '.webp' });
        else void this.openStall(shop, kind, x, z);
      },
    });
  }

  private async openStall(shop: Shop, kind: 'restaurant' | 'shop', x: number, z: number) {
    if (!this.stData) return;
    try {
      const com = await this.ctx.api.commerce();
      this.ctx.ui.toast(kind === 'restaurant' ? '店主：坐低慢慢食，试下本地招牌。' : '店主：呢度有广府非遗手作，边睇边试。', 'ok', 2600);
      if (kind === 'restaurant') {
        openMenu(this.ctx.ui, {
          api: this.ctx.api, station: this.stData, shop, rates: com.currencyRates,
          onOrder: (_order, paid) => {
            this.serveDish(x, z);
            this.ctx.ui.toast('已付 ¥' + paid + ' 游戏币 · 店主：慢慢食，广州味。', 'ok', 4200);
          },
        });
      } else {
        if (shop.id === 'TYXL-S3') {
          openMenu(this.ctx.ui, { api: this.ctx.api, station: this.stData, shop: { ...shop, products: shop.products.filter(p => p.tags?.includes('guangcai')) }, goods: true, rates: com.currencyRates });
          return;
        }
        openShop(this.ctx.ui, { api: this.ctx.api, station: this.stData, shop, disclosure: com.disclosure, rates: com.currencyRates });
        this.ctx.ui.toast('店主：呢度有广府非遗手作，买件手信再走。', 'ok', 3600);
      }
    } catch {
      this.ctx.ui.toast('店主暂时行开咗，等阵再来。', 'warn');
    }
  }

  private serveDish(x: number, z: number) {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.28, 0.16, 16), new THREE.MeshStandardMaterial({ color: 0xeee4cf, roughness: 0.7 }));
    bowl.position.set(x, 1.2, z - 0.3); this.scene.add(bowl);
    const food = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.04, 16), new THREE.MeshStandardMaterial({ color: 0xc98d4d, roughness: 0.65 }));
    food.position.set(x, 1.29, z - 0.3); this.scene.add(food);
    const steam = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.02, 5, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }));
    steam.rotation.x = Math.PI / 2; steam.position.set(x, 1.55, z - 0.3); this.scene.add(steam);
  }

  private setGuideGoals() {
    if (!this.guide) return;
    const stalls = this.ctx.interactor.all().filter(i => i.id.startsWith('stall-'));
    const ex = this.origin.x + 70; const zh = this.stationName.zh.replace('站', '');
    if (this.zone === 'street' && this.indoorReturn) {
      this.guide.setGoals([{ id: 'back', text: () => '参观展陈 · 返回地标门前', at: () => this.indoorReturn!, near: 0.65 }]);
      return;
    }
    this.guide.setGoals(this.zone === 'street' ? [
      { id: 'culture', text: () => '前往人文地标 · ' + (this.landmarkSpec?.name ?? zh + '人文'), at: () => (this.landmarkDoor ?? this.landmarkAt) ?? { x: ex + 92, z: this.origin.z + 12 }, near: 4, arrived: () => '已到达 ' + (this.landmarkSpec?.name ?? '人文地标') },
      ...stalls.map(it => ({ id: it.id, text: it.label, at: () => it.position, near: 2.5 })),
      { id: 'back', text: () => '返回地铁站 · 站厅', at: () => (this as any).xmkBackAt ?? { x: ex + 3, z: this.origin.z }, near: 3.7, arrived: () => '回到出站口' },
    ] : [{ id: 'transit', text: () => {
      if (this.ride) return this.ride.down ? '扶梯下行 · 前往站台' : '扶梯上行 · 前往站厅';
      if (this.services.some(service => service.occupied)) return '列车停稳开门后，走出靠站台一侧的车门';
      if (this.ctx.player.position.y < this.deckY + 1.2) return this.lastHallExit ? '查看双向到站屏，开门后走进车厢' : '乘扶梯上行到站厅';
      return this.lastHallExit ? '刷卡进闸，乘扶梯下行' : '经过客服中心，刷卡出闸';
    } }]);
  }

  private setZone() {
    // 街面只保留"地铁口"雨棚：站厅临街门洞构件在外面不显示（避免街面出现第二处地铁建筑）
    this.scene.traverse((o) => {
      if ((o.name || '').startsWith('metro-portal')) o.visible = this.zone === 'station';
    });
    this.ctx.ui.setLocation({ zh: this.stationName.zh + '站', en: this.stationName.en + ' · station world' }, this.zone === 'station' ? { zh: '站台 / 站厅', en: 'Platform / Concourse' } : { zh: '真实街区', en: 'Real street' });
    this.setGuideGoals();
  }

  private boundaryWarnAt = 0;
  private boundaryCool = 0;

  /** M1：同场景行驶——在同一个 scene / 同一套世界坐标里把车厢开到下一个站台 */
  /** M2：到站后在同场景里把目标站的站厅建出来（复用 ConcourseScene） */
  /** M2：到站后在楼梯顶建一座完整站厅（自建，避免把 ConcourseScene 的整段坡道搬过来） */
  private buildDestHall(to: string | undefined, x1: number, dir: 1 | -1) {
    if (!to) return;
    try {
      const ex = (this as any).journeyExit as { x: number; dir: 1 | -1 } | undefined;
      const exX = ex?.x ?? (x1 + dir * 68);
      const z0 = this.origin.z;
      const g = new THREE.Group();
      const wall = new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.9 });
      const floor = new THREE.MeshStandardMaterial({ color: 0xb9b3a6, roughness: 0.95 });
      const metal = new THREE.MeshStandardMaterial({ color: 0x9aa3a5, roughness: 0.45, metalness: 0.55 });
      const glass = new THREE.MeshPhysicalMaterial({ color: 0x9fc6d0, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.35 });
      const L = 44, W = 22, H = 4.4;
      const base = this.hallY;                                   // 跟随主站厅标高（方案 A）
      const midX = exX + dir * (L / 2 + 1);
      const box = (w2: number, h2: number, d2: number, px: number, py: number, pz: number, m: THREE.Material) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w2, h2, d2), m);
        mesh.position.set(midX + dir * px, base + py, z0 + pz);
        mesh.castShadow = false; mesh.receiveShadow = true;
        g.add(mesh); return mesh;
      };
      box(L, 0.3, W, 0, 0.32, 0, floor);                       // 站厅地板
      box(L, 0.3, W, 0, H, 0, wall);                           // 吊顶
      box(L, H, 0.4, 0, H / 2, -W / 2, wall);                  // 侧墙
      box(L, H, 0.4, 0, H / 2, W / 2, wall);
      box(0.4, H, W, L / 2 - 1, H / 2, 0, wall);               // 远端墙
      // 闸机 6 台
      for (let i = 0; i < 6; i++) {
        const zz = -7.5 + i * 3;
        box(1.0, 1.1, 1.5, -2, 0.95, zz, metal);
        box(0.9, 0.08, 1.2, -2, 1.55, zz, glass);
      }
      // 售票机
      for (const zz of [-8, 8]) box(0.7, 1.9, 1.1, 6, 1.4, zz, metal);
      // 吊灯
      for (const px of [-14, 0, 14]) {
        box(0.5, 0.16, 2.4, px, H - 0.35, 0, new THREE.MeshBasicMaterial({ color: 0xfff6e2 }));
        const pl = new THREE.PointLight(0xfff0da, 3.2, 26, 1.5);
        pl.position.set(midX + dir * px, base + H - 0.6, z0);
        this.scene.add(pl);
      }
      this.scene.add(g);
      this.destHall = g;
      const bb = new THREE.Box3().setFromObject(g);
      this.destHallBox = { minX: bb.min.x, maxX: bb.max.x, minZ: bb.min.z, maxZ: bb.max.z };
      console.warn('[journey] 目标站厅(自建):', to, Math.round(bb.min.x), '~', Math.round(bb.max.x));
    } catch (e) { console.warn('[journey] destHall 失败', String(e).slice(0, 160)); }
  }

  /** 把与站前自建骑楼重叠的城市 OSM 建筑整栋隐藏（沿用 CJC 的做法，六站通用） */
  private beginJourney(svc: StationService) {
    if (this.journey && !this.journey.done) return false;   // 一次只跑一段
    const dir = svc.dir as 1 | -1;
    const car = svc.car;
    const x0 = car.position.x;
    const x1 = x0 + dir * 600;
    // M3：报站 / PIS —— 发车时报下一站
    this.journeyDestName = (svc.to && (LANDMARKS as Record<string, { name: string }>)[svc.to]?.name) || '终点站';
    announce('下一站，' + this.journeyDestName + '。列车启动，请扶稳坐好。', 'Next station, ' + this.journeyDestName + '. Please hold on.');
    this.ctx.ui.toast('下一站 · ' + this.journeyDestName, 'ok', 2600);
    const half = Math.abs(x1 - x0) / 2 + 30;
    const mid = (x0 + x1) / 2;
    // 隧道：顶棚 + 地板 + 两侧"窗下墙/窗上墙"，中间留 1.2m 窗带（M3 车窗景）
    const tunnelM = new THREE.MeshStandardMaterial({ color: 0x36383b, roughness: 1 });
    this.box(half * 2, 0.3, 6.6, mid, this.deckY + 3.05, svc.z, tunnelM, false);
    this.box(half * 2, 0.3, 6.6, mid, this.deckY - 0.95, svc.z, tunnelM, false);
    for (const zz of [-3.25, 3.25]) {
      this.box(half * 2, 1.15, 0.25, mid, this.deckY + 0.55, svc.z + zz, tunnelM, false);
      this.box(half * 2, 0.75, 0.25, mid, this.deckY + 2.65, svc.z + zz, tunnelM, false);
    }
    // 窗外滚动的城市景片
    {
      const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 256;
      const g2 = cv.getContext('2d')!;
      const sky = g2.createLinearGradient(0, 0, 0, 256);
      sky.addColorStop(0, '#bcd4e6'); sky.addColorStop(0.55, '#e6e2d8'); sky.addColorStop(1, '#c9c4b8');
      g2.fillStyle = sky; g2.fillRect(0, 0, 1024, 256);
      for (let i = 0; i < 42; i++) {
        const bw = 40 + Math.random() * 90, bh = 60 + Math.random() * 140, bx = (i * 97) % 1024, by = 256 - bh;
        g2.fillStyle = ['#8f9aa6', '#a9a294', '#b8b2a4', '#8a8f96'][i % 4];
        g2.fillRect(bx, by, bw, bh);
        g2.fillStyle = 'rgba(255,238,200,0.55)';
        for (let wy = by + 10; wy < 250; wy += 16) for (let wx = bx + 6; wx < bx + bw - 8; wx += 14) if (Math.random() > 0.35) g2.fillRect(wx, wy, 6, 8);
      }
      const tex = new THREE.CanvasTexture(cv);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(6, 1);
      tex.colorSpace = THREE.SRGBColorSpace;
      for (const zz of [-5.2, 5.2]) {
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, 3.6), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
        plane.position.set(mid, this.deckY + 1.5, svc.z + zz);
        plane.rotation.y = zz > 0 ? Math.PI : 0;
        this.scene.add(plane);
      }
      this.journeyScroll = tex;
    }
    const rail = new THREE.MeshStandardMaterial({ color: 0x535457, roughness: 0.76 });
    for (const gauge of [-0.72, 0.72]) this.box(half * 2, 0.15, 0.07, mid, this.deckY - 1.08, svc.z + gauge, rail, false);
    // 终点站台：复制本站 kit 放到 x1
    const kit = this.kitRoot?.clone(true);
    if (kit) {
      kit.position.x += dir * 600;
      this.scene.add(kit);
      // 终点站外壳：顶棚 + 侧墙 + 端墙，避免到站抬头看到天空（M2 临时壳，站厅/城市后续再建）
      const shellM = new THREE.MeshStandardMaterial({ color: 0x8f8a80, roughness: 0.92 });
      const cx = kit.position.x;
      this.box(150, 0.4, 22, cx, this.deckY + 4.6, this.origin.z, shellM, false);      // 顶棚
      this.box(150, 4.6, 0.5, cx, this.deckY + 2.3, this.origin.z - 10.6, shellM, false); // 北墙
      this.box(150, 4.6, 0.5, cx, this.deckY + 2.3, this.origin.z + 10.6, shellM, false); // 南墙
      this.box(0.5, 4.6, 22, cx - dir * 75, this.deckY + 2.3, this.origin.z, shellM, false); // 端墙
      // 终点站台出口：端墙上的门洞 + 上行楼梯 + 导视牌（M2 的"往站厅"入口）
      const exitX = cx + dir * 68;
      (this as any).journeyExit = { x: exitX, dir };
      const stairM = new THREE.MeshStandardMaterial({ color: 0x8a8d8a, roughness: 0.78 });
      for (let i = 0; i < 44; i++) {
        const sx2 = exitX - dir * (22 - i * 0.5);
        const sy = this.deckY + ((i + 1) / 44) * (this.hallY - this.deckY);
        this.box(0.5, 0.21, 4.2, sx2, sy - 0.105, this.origin.z, stairM, false);
      }
      this.box(3.0, 3.6, 0.2, exitX - dir * 11, this.deckY + 1.8, this.origin.z - 2.6, shellM, false);
      this.box(3.0, 3.6, 0.2, exitX - dir * 11, this.deckY + 1.8, this.origin.z + 2.6, shellM, false);
      this.box(3.0, 0.3, 5.4, exitX - dir * 11, this.deckY + 3.7, this.origin.z, shellM, false);
      // 楼梯通道清障：站台端头到站厅之间的碰撞段全部裁掉，否则走不上去
      this.collision.cutRect(exitX - dir * 14, this.origin.z - 4, exitX + dir * 3, this.origin.z + 4);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.6),
        new THREE.MeshBasicMaterial({ map: textBoard([{ text: '↑ 站厅 · Concourse', size: 46, color: '#f0e6cf', weight: 700 }], 1024, 192) }));
      sign.position.set(exitX - dir * 11.2, this.deckY + 3.2, this.origin.z);
      sign.rotation.y = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
      this.scene.add(sign);
      for (const off of [-40, 0, 40]) {
        const l = new THREE.PointLight(0xfff0da, 3.2, 26, 1.6);
        l.position.set(cx + off, this.deckY + 3.9, this.origin.z);
        this.scene.add(l);
      }
    }
    (this as any).savedCollision = this.ctx.player.collision;
    this.ctx.player.collision = new CollisionWorld(4); // 途中不撞站体
    (svc as unknown as { journeyOwned?: boolean }).journeyOwned = true;
    this.journey = { car, svc, dir, x0, x1, v: 0, done: false,
      lx: this.ctx.player.position.x - car.position.x, lz: this.ctx.player.position.z - car.position.z };
    svc.suspended = true;
    console.warn('[journey] begin', { dir, x0: Math.round(x0), x1: Math.round(x1), px: +this.ctx.player.position.x.toFixed(1) });
    return true;
  }

  update(dt: number, time: number) {
    if (this.journey) {
      const j = this.journey;
      if (!j.done) {
        j.v = Math.min(23, j.v + 1.5 * dt);
        const step = j.v * dt;
        const remain = Math.abs(j.x1 - j.car.position.x);
        const move = Math.min(step, remain);
        const beforeX = j.car.position.x;
        j.car.position.x += j.dir * move;
        if (this.journeyScroll) this.journeyScroll.offset.x -= j.dir * move * 0.0022;
        const afterX = j.car.position.x;
        this.ctx.player.position.y = this.deckY;
        this.ctx.player.syncView();
        this.ctx.player.position.x = j.car.position.x + j.lx;
        this.ctx.player.position.z = j.car.position.z + j.lz;
        this.ctx.player.position.y = this.deckY;
        this.ctx.player.syncView();
        if (remain <= 0.05) {
          j.done = true; j.v = 0;
          // 到站：登记终点站台（高度/碰撞），开门并交回服务自己走开门动画
          (this as any).journeyBox = { minX: j.x1 - 70, maxX: j.x1 + 70, minZ: this.origin.z - 11, maxZ: this.origin.z + 11 };
          j.svc.onDepart = undefined;
          // 把服务的停靠点搬到终点，否则恢复更新后会把车厢瞬移回起点站台
          j.svc.stop = j.x1;
          j.svc.distance = 0;
          j.svc.suspended = false;
          if ((this as any).savedCollision) this.ctx.player.collision = (this as any).savedCollision;
          j.svc.phase = 'open';
          j.svc.timer = 40;
          console.warn('[journey] 到站', Math.round(j.car.position.x));
          announce(this.journeyDestName + '到了。列车停稳，开门后请下车。', 'We have arrived at ' + this.journeyDestName + '.');
          this.ctx.ui.toast('已到站 · ' + this.journeyDestName, 'ok', 3000);
          this.buildDestHall(j.svc.to, j.x1, j.dir);
        }
      }
    }
    // 楼层剔除：站在地下时只画地下，站在地面时只画地面（灯不参与）
    if (this.cullSplit) {
      const feetY = this.ctx.player.position.y;
      const atShaft = this.ride !== null || (Math.abs(this.ctx.player.position.z - this.origin.z) < 2.6 &&
        Math.abs(this.ctx.player.position.x - this.origin.x - 9) < 6);
      // Both paid levels are below grade. Keep the surface visible at
      // the entrance and during the ride through the escalator shaft.
      const atExit = this.exitAt && this.ctx.player.position.x > this.exitAt.x - 20;
      const showSurface = this.groundStation || this.zone === 'street' || feetY > -1.5 || atShaft || !!atExit;
      for (const o of this.cullSplit.above) o.visible = showSurface;
      for (const o of this.cullSplit.below) o.visible = atShaft || feetY < -1;
    }
    // 扶梯载人推进（并入主循环，避免独立 rAF 泄漏）
    if (this.ride) {
      this.ride.t += dt / 3;
      const k = Math.min(1, this.ride.t);
      const e = k * k * (3 - 2 * k);
      const pos = this.ctx.player.position;
      pos.lerpVectors(this.ride.from, this.ride.to, e);
      const progress = THREE.MathUtils.clamp((pos.x - this.origin.x) / 11, 0, 1);
      pos.y = this.deckY + (this.hallY - this.deckY) * progress;
      this.ctx.player.syncView();
      if (k >= 1) {
        this.zone = 'station';
        this.ctx.ui.setLocation({ zh: this.stationName.zh + '站', en: this.stationName.en + ' · station world' },
          this.ride.down ? { zh: '地下站台', en: 'Platform' } : { zh: '地面站厅', en: 'Concourse' });
        this.ctx.ui.toast(this.ride.down ? '已到站台层' : '已到站厅', 'info', 1600);
        this.ride = null;
      }
    }
    // The boundary is advisory. Never push a player through walls or off an open path.
    if (this.zone === 'street') {
      const px = this.ctx.player.position.x, pz = this.ctx.player.position.z;
      const dx = px - this.origin.x, dz = pz - (this.origin.z - 140);
      const dOff = Math.max(Math.abs(dx) - 240, Math.abs(dz) - 200, 0);
      if (dOff > 0) {
        this.boundaryCool -= dt;
        if (this.boundaryCool <= 0) {
          this.boundaryCool = 6;
          this.ctx.ui.toast('前方街区暂未开放，请沿指引前往地标', 'warn', 2600);
        }

      }
    }
    if (this.farLod.length) {
      const px = this.ctx.player.position.x;
      for (const f of this.farLod) f.m.visible = Math.abs(px - f.x) > 90;
    }
    const oldX = this.ctx.player.position.x;
    const oldZ = this.ctx.player.position.z;
    const aboard = this.services.some(s => s.occupied);
    this.ctx.player.collision = aboard ? null : this.collision;
    if (!this.ride) this.ctx.player.update(dt);
    this.streetSky.follow(this.ctx.player.position);
    for (const service of this.services) service.update(dt, oldZ, oldX);
    if (this.trainLook && !this.services.some(service => service.occupied)) {
      this.trainLook = false;
      for (const e of this.stationLights) e.l.intensity = e.i;
      this.applyStationLook();
    }
    this.updateAtmosphere(dt);
    const sec = Math.floor(time);
    const showBoards = this.groundStation ? this.zone === 'station' : this.ctx.player.position.y < -1;
    for (const board of this.boards) for (const panel of board.panels) panel.visible = showBoards;
    if (showBoards && sec !== this.lastBoardSec) { this.lastBoardSec = sec; this.drawBoard(); }
    this.concourse?.animate(dt, time, this.concourseGroup?.position);
    this.concourse?.updateEmbeddedGates(dt);
    if (this.indoorReturn && (this.zone !== 'street' || this.indoorReturn.distanceTo(this.ctx.player.position) > 18)) {
      this.indoorReturn = null;
      this.setGuideGoals();
      this.guide?.select('back');
    }
    this.guide?.update(dt);
    if (this.cjcDoors.length) {
      const dist = Math.hypot(this.ctx.player.position.x - this.cjcGate.x, this.ctx.player.position.z - this.cjcGate.z);
      const target = dist < 14 ? 1 : 0;
      for (const d of this.cjcDoors) {
        const want = target * (d.dir * 1.2);
        d.pivot.rotation.y += (want - d.pivot.rotation.y) * Math.min(1, dt * 2.6);
      }
      // only a shut gate blocks: open leaves must not leave an air wall behind
      const shut = Math.abs(this.cjcDoors[0].pivot.rotation.y) < 0.25;
      for (const s of this.cjcDoorSegs) s.enabled = shut;
    }
    if (this.cjcSideHalls.length) {
      const p = this.ctx.player.position;
      for (const h of this.cjcSideHalls) {
        const near = Math.hypot(p.x - h.x, p.z - h.z) < 9;
        for (const leaf of h.leaves) {
          const want = near ? (leaf.userData.dir as number) : 0;
          leaf.rotation.y += (want - leaf.rotation.y) * Math.min(1, dt * 2.4);
        }
        for (const seg of h.segs) seg.enabled = !near;
      }
    }
    for (const tex of this.escalatorMaps) tex.offset.y += dt * 0.9;
    const pp = this.ctx.player.position;
    if (!this.ride && Math.abs(pp.z - this.origin.z) < 2.2) {
      if (oldX <= this.origin.x && pp.x > this.origin.x && pp.y < -5) this.startEscalator(false);
      if (oldX >= this.origin.x + 11 && pp.x < this.origin.x + 11 && Math.abs(pp.y - this.hallY) < 0.45) this.startEscalator(true);
    }
    if (this.handrailTex) this.handrailTex.offset.x += dt * 0.55 * this.escalatorDir;
    for (const m of this.handrailMarkers) {
      m.position.x += dt * 2.2 * this.escalatorDir;
      if (m.position.x > this.origin.x + 11) m.position.x = this.origin.x;
      if (m.position.x < this.origin.x) m.position.x = this.origin.x + 11;
      const tt = (m.position.x - this.origin.x) / 11; m.position.y = this.deckY + ((this.hallY) - this.deckY) * tt + 0.9;
    }
    this.signalT = (this.signalT + dt) % 14;
    for (const sg of this.signals) { const ph = (this.signalT + sg.offset) % 14; sg.red.emissiveIntensity = ph >= 8.4 ? 1.4 : 0.08; sg.green.emissiveIntensity = ph < 7 ? 1.4 : 0.08; }
    const z = this.ctx.player.position.z;
    const x = this.ctx.player.position.x;
    if (this.concourseGroup) {
      const hall = (this as any).hallBox as { minX: number; maxX: number; minZ: number; maxZ: number } | undefined;
      const p = this.ctx.player.position;
      const nearHall = hall
        ? p.x > hall.minX - 30 && p.x < hall.maxX + 30 && p.z > hall.minZ - 20 && p.z < hall.maxZ + 20
        : p.x < this.origin.x + 72;
      // The station stair cheek walls extend above grade. They belong only to the hall.
      this.hallSteps.visible=this.zone==='station' && nearHall;
      const visible = (this.ride !== null || p.y > this.deckY + 2) && nearHall;
      if (visible !== this.hallVisible) { setGroupVisible(this.concourseGroup, visible); this.hallVisible = visible; }
    }
    const gd = (this as any).gxDoors as THREE.Object3D | undefined;
    if (gd) {
      const target = (this as any).gxDoorOpen ? 1 : 0;
      (this as any).gxDoorT += (target - (this as any).gxDoorT) * Math.min(1, dt * 4);
      const a = (this as any).gxDoorT * (Math.PI * 100 / 180);
      // 铰链在门扇自身的节点上：gltf.scene 只是容器，要转到它的子节点才是绕铰链
      const leafOf = (n: THREE.Object3D) => (n.children[0] ?? n) as THREE.Object3D;
      const k0 = leafOf(gd.children[0]); const k1 = leafOf(gd.children[1]);
      if (this.templeDoor) this.templeDoor.enabled = a < .55;
      if (k0) k0.rotation.y = a;
      if (k1) k1.rotation.y = -a;
    }

    const gateOpen = performance.now() < this.fallbackGateUntil;
    this.flaps.forEach((f) => { const t = gateOpen ? f.dir * 1.3 : 0; f.pivot.rotation.y += (t - f.pivot.rotation.y) * Math.min(1, dt * 7); });
    this.people.forEach((p, i) => {
      const oldX = p.position.x, oldZ = p.position.z;
      if (p.activity === 'walk') p.position.z = Math.min(this.origin.z + 32, Math.max(this.origin.z + 3, p.position.z + Math.sin(time * 0.3 + i) * dt * 1.2));
      const moved = syncWalkMotion(p, oldX, oldZ, dt);
      if (moved > 1e-6) p.rotation.y = p.position.z > oldZ ? Math.PI : 0;
      this.crowdAnimation.update(p, dt, this.ctx.player.position);
    });
    const carInCrossing = this.crossings.some((cx) => this.traffic.some((c) => Math.abs(c.g.position.x - cx) < 8));
    const carApproaching = this.crossings.some((cx) => this.traffic.some((c) => c.v > 0.4 && (c.dir > 0 ? c.g.position.x < cx - 2 && cx - c.g.position.x < 22 : c.g.position.x > cx + 2 && c.g.position.x - cx < 22)));
    for (const w of this.streetWalkers) {
      const oldX = w.c.position.x, oldZ = w.c.position.z;
      const pedRed = ((this.signalT + (this.signals[w.crossIdx]?.offset ?? 0)) % 14) >= 8.4;
      if (w.cross && w.idx === 2 && (!pedRed || carInCrossing || carApproaching)) {
        const q = w.queue; const qx = q.x - w.c.position.x, qz = q.z - w.c.position.z, qd = Math.hypot(qx, qz);
        if (qd > 0.05) { const step = Math.min(qd, 1.2 * dt) / qd; w.c.position.x += qx * step; w.c.position.z += qz * step; w.c.rotation.y = Math.atan2(-qx, -qz); }
        const moved = syncWalkMotion(w.c, oldX, oldZ, dt);
        w.c.activity = moved > 1e-6 ? 'walk' : 'idle';
        this.crowdAnimation.update(w.c, dt, this.ctx.player.position);
        continue;
      }
      if (w.wait > 0) { w.wait -= dt; w.c.activity = 'idle'; }
      else {
        w.c.activity = 'walk';
        const tgt = w.points[w.idx]; const dx = tgt.x - w.c.position.x, dz = tgt.z - w.c.position.z; const dist = Math.hypot(dx, dz);
        if (dist < 0.22) { w.idx = (w.idx + 1) % w.points.length; w.wait = w.points.length === 3 && w.idx !== 0 ? 0.8 : 0; }
        else { const step = Math.min(dist, w.speed * dt) / Math.max(0.001, dist); w.c.position.x += dx * step; w.c.position.z += dz * step; w.c.rotation.y = Math.atan2(-dx, -dz); }
      }
      syncWalkMotion(w.c, oldX, oldZ, dt);
      this.crowdAnimation.update(w.c, dt, this.ctx.player.position);
    }
    // 动态障碍：行人 / 车辆 / 活人 NPC 都会被写进碰撞世界，玩家不再能直接穿过他们
    {
      const px = this.ctx.player.position.x, pz = this.ctx.player.position.z;
      const near = (x: number, z: number) => Math.hypot(x - px, z - pz) < 30;
      const dyn: Disc[] = [];
      for (const w of this.streetWalkers) if (near(w.c.position.x, w.c.position.z)) dyn.push({ x: w.c.position.x, z: w.c.position.z, r: 0.34, y0: w.c.position.y, y1: w.c.position.y + 1.8 * w.c.outfit.height });
      for (const p of this.people) if (p.visible && near(p.position.x, p.position.z)) dyn.push({ x: p.position.x, z: p.position.z, r: 0.34, y0: p.position.y, y1: p.position.y + 1.8 * p.outfit.height });
      for (const c of this.traffic) if (near(c.g.position.x, c.g.position.z)) dyn.push({ x: c.g.position.x, z: c.g.position.z, r: 1.15, y0: c.g.position.y, y1: c.g.position.y + 2.5 });
      this.collision.setDynamic(dyn);
    }
    for (const c of this.traffic) {
      let v = c.speed;
      let toStop = 999; let nearestCross = 0;
      this.crossings.forEach((cx, i) => { const d = c.dir > 0 ? cx - 3 - c.g.position.x : c.g.position.x - (cx + 3); if (d > 0 && d < toStop) { toStop = d; nearestCross = i; } });
      const carPhase = ((this.signalT + (this.signals[nearestCross]?.offset ?? 0)) % 14);
      if (carPhase >= 7 && toStop < 13) v = 0;
      // 只与同向、前方最近的一辆比：原来对每辆车遍历全表（O(n²)），车多时纯浪费
      let ahead = Infinity;
      for (const o of this.traffic) {
        if (o === c || o.dir !== c.dir) continue;
        const gap = c.dir > 0 ? o.g.position.x - c.g.position.x : c.g.position.x - o.g.position.x;
        if (gap > 0 && gap < ahead) ahead = gap;
      }
      if (ahead < 7) v = Math.min(v, Math.max(0, (ahead - 3) * 0.7));
      c.v = v;
      c.g.position.x += c.dir * v * dt;
      if (c.g.position.x > c.max) { c.dir = -1; c.turn = 1.6; } if (c.g.position.x < c.min) { c.dir = 1; c.turn = 1.6; }
      c.g.rotation.y = c.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
      const close = c.g.position.distanceToSquared(this.ctx.player.position) < 75 ** 2;
      if (close !== c.g.userData.close) {
        c.g.userData.close = close;
        for (const part of c.g.children) part.visible = close || part.name === 'body' || part.name === 'windows';
      }
      const tail = (c.g.userData.tailMats as THREE.MeshStandardMaterial[] | undefined)?.[0]; if (tail) tail.emissiveIntensity = v < c.speed * 0.55 ? 1.35 : 0.35;
      c.turn = Math.max(0, c.turn - dt); const blink = c.turn > 0 && Math.sin((1.6 - c.turn) * 14) > 0 ? 1.25 : 0.06;
      const tl = c.g.userData.turnL as THREE.MeshStandardMaterial | undefined; const tr = c.g.userData.turnR as THREE.MeshStandardMaterial | undefined;
      if (tl && tr) { tl.emissiveIntensity = c.dir < 0 ? blink : 0.06; tr.emissiveIntensity = c.dir > 0 ? blink : 0.06; }
    }
  }

  leave() { this.ctx.ui.root.classList.remove('commuting'); this.ctx.player.ceilingAt = null; this.ctx.player.heightAt = () => 0; this.ctx.engine.setCityPost(false); this.guide?.dispose(); this.guide = null; this.ctx.player.opts.walkSpeed = this.prevWalk; this.ctx.player.opts.runSpeed = this.prevRun; this.ctx.player.opts.eyeHeight = this.prevEye; }
  dispose() { this.entranceProbe?.dispose(); for (const service of this.services) service.dispose(); this.wetHall?.dispose(); this.wetHall?.removeFromParent(); this.wetHall?.geometry.dispose(); this.wetPlatform?.dispose(); this.wetPlatform?.removeFromParent(); this.wetPlatform?.geometry.dispose(); this.streetSky?.dispose(); disposeObject(this.scene); }
}

