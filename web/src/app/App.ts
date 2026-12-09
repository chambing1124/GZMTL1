import { Engine } from '../core/Engine';
import { applyRenderBudget, limitPointLights } from '../core/renderBudget';
import type { Scene } from 'three';
import { Input } from '../core/Input';
import { Assets } from '../core/Assets';
import { FPController } from '../core/FPController';
import { Interactor } from '../core/Interactor';
import { i18n, t } from '../core/i18n';
import { ApiClient, ApiError } from '../api/client';
import type { ExitResult, LineInfo } from '../api/types';
import { Store, type Location } from './store';
import { UI } from '../ui/UI';
import type { GameScene, Nav, Prepared, SceneContext, SceneFactory, SceneId, SceneParams } from '../scenes/types';
import { openTitle } from '../ui/panels/title';
import { openLineMap } from '../ui/panels/lineMap';
import { openPassport } from '../ui/panels/passport';
import { openShare } from '../ui/panels/share';
import { openSettings, openHelp } from '../ui/panels/settings';
import { tapGate } from '../ui/panels/gate';
import { PlayerBody } from '../world/playerBody';
import { claimDaily, earn, firstPurse, markStarted, REWARD, visitReward } from './wallet';

const REGISTRY: Record<SceneId, () => Promise<SceneFactory<any>>> = {
  ride: () => import('../scenes/RideScene').then((m) => m.default),
  platform: () => import('../scenes/PlatformScene').then((m) => m.default),
  concourse: () => import('../scenes/ConcourseScene').then((m) => m.default),
  city: () => import('../scenes/CityScene').then((m) => m.default),
  shop: () => import('../scenes/ShopScene').then((m) => m.default),
  world: () => import('../scenes/CJCWorldScene').then((m) => (ctx: SceneContext) => new m.default(ctx)),
  xlworld: () => import('../scenes/XLWorldScene').then((m) => (ctx: SceneContext) => new m.default(ctx)),
  stationworld: () => import('../scenes/StationWorld').then((m) => (ctx: SceneContext) => new m.default(ctx)),
  streetsample: () => import('../scenes/StreetSample').then((m) => (ctx: SceneContext) => new m.default(ctx)),
  stop: () => import('../scenes/StopScene').then((m) => (ctx: SceneContext) => new m.default(ctx)),
};

/** A scene loading (or loaded) in the background for a seamless swap (Nav.prepare / Nav.handoff). */
class PreparedScene<K extends SceneId> implements Prepared<K> {
  state: Prepared['state'] = 'loading';
  scene: GameScene<K> | null = null;
  ready!: Promise<boolean>;
  constructor(
    readonly id: K,
    readonly params: SceneParams[K],
  ) {}
}

/** Composition root + navigator (state machine between ride / platform / city / shop). */
export class App implements Nav {
  readonly engine: Engine;
  readonly input: Input;
  readonly assets = new Assets();
  readonly api = new ApiClient('');
  readonly store = new Store();
  readonly ui: UI;
  readonly player: FPController;
  readonly interactor = new Interactor();
  /** first-person body (hands, arms, torso, legs) that follows the walker in every scene */
  readonly body = new PlayerBody();
  line!: LineInfo;
  ctx!: SceneContext;
  current: GameScene | null = null;
  private busy = false;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.engine = new Engine(canvas);
    this.input = new Input(canvas);
    this.ui = new UI(uiRoot, this.input, this.store, this.engine);
    this.player = new FPController(this.engine.camera, this.input);
  }

  async boot() {
    const s = this.store.settings;
    i18n.set(s.lang);
    document.documentElement.lang = s.lang === 'zh' ? 'zh-CN' : 'en';
    this.applySettings();
    this.store.on('settings', (st) => {
      const langChanged = st.lang !== i18n.lang;
      i18n.set(st.lang);
      if (langChanged) this.api.track('lang_switch');
      this.applySettings();
    });

    this.ui.showLoading(null);
    this.engine.setQuality(s.quality);
    this.engine.start();

    const online = await this.api.connect();
    try {
      this.line = await this.api.line();
    } catch (e) {
      this.ui.hideLoading();
      this.ui.toast(t('error'), 'warn', 8000);
      throw e;
    }
    if (online) this.api.ensureVisitor(i18n.lang).catch(() => {});
    this.api.track('session_start');
    if (firstPurse) setTimeout(() => this.ui.toast(t('welcomePurse'), 'info', 6000), 1200);
    const daily = claimDaily();
    if (daily && !firstPurse) setTimeout(() => this.ui.toast(t('rewardDaily'), 'ok', 5000), 3200);
    markStarted();

    this.ctx = {
      engine: this.engine,
      input: this.input,
      assets: this.assets,
      api: this.api,
      store: this.store,
      ui: this.ui,
      player: this.player,
      interactor: this.interactor,
      nav: this,
      line: this.line,
    };

    this.engine.onUpdate = (dt, time) => {
      if (!this.current) return;
      this.current.update(dt, time);
      this.body.ensureIn(this.current.scene);
      this.body.update(dt, this.player);
      if (!this.ui.modalOpen) this.interactor.update(this.engine.camera, this.player.position);
    };
    this.interactor.onFocus = (it) => this.ui.prompt(it);
    this.input.on('interact', () => {
      if (!this.ui.modalOpen && !this.busy) this.interactor.activate();
    });
    this.ui.handlers.action = () => {
      if (!this.ui.modalOpen && !this.busy) this.interactor.activate();
    };
    this.ui.handlers.map = () => this.openLineMap(false);
    this.ui.handlers.jump = (key) => this.platform({ station: key, arrival: 'train', direction: 1 });
    this.ui.handlers.passport = () => this.openPassport();
    this.ui.handlers.settings = () => openSettings(this.ui, this.store);
    this.ui.handlers.help = () => openHelp(this.ui, this.input.isTouch);
    this.input.on('key', (code) => {
      if (this.ui.modalOpen || this.busy || !this.current) return;
      if (code === 'KeyM') this.openLineMap(false);
      else if (code === 'KeyP') this.openPassport();
      else if (code === 'KeyH') openHelp(this.ui, this.input.isTouch);
    });

    this.ui.hideLoading();
    if (!online) setTimeout(() => this.ui.toast(t('offline'), 'warn', 6000), 800);

    const q = new URLSearchParams(location.search);
    if (q.get('hud') === '0') document.body.classList.add('no-hud');
    if (await this.debugRoute(q)) return;
    // deep link from a share page: /?station=DSK&from=share
    const deep = q.get('station');
    if (deep && this.line.stations.some((st) => st.key === deep && st.explorable)) {
      await this.platform({ station: deep, arrival: 'train', direction: 1 });
      return;
    }
    this.title();
  }

  /**
   * Dev/screenshot deep links (also usable for demos):
   *   ?scene=ride&from=XL&to=CJC   ?scene=platform&station=DSK   ?scene=city&station=DSK&exit=B
   *   ?scene=shop&station=DSK&shop=DSK-S1   optional &cam=x,yNorth,headingDeg[,pitchDeg][,eyeHeight] in scene-local metres
   *   &hud=0 hides the overlay; window.__gzl1Ready is set once the scene is shown.
   */
  private async debugRoute(q: URLSearchParams): Promise<boolean> {
    const scene = q.get('scene');
    if (!scene) return false;
    const station = q.get('station') || 'DSK';
    if (scene === 'world') await this.go('world', { station, start: (q.get('start') as any) || 'platform' }, { zh: '陈家祠站 · 连续世界试点', en: 'Chen Clan Academy · continuous world' });
    else if (scene === 'xlworld') await this.go('xlworld', { station, start: (q.get('start') as any) || 'platform' }, { zh: '西塱站 · 连续世界', en: 'Xilang · continuous world' });
    else if (scene === 'stationworld') await this.go('stationworld', { station, start: (q.get('start') as any) || 'platform', plaza: q.get('plaza') === '1' } as any, { zh: this.stationName(station).zh + '站', en: this.stationName(station).en + ' · station world' });
    else if (scene === 'streetsample') await this.go('streetsample', { variant: q.get('variant') === 'before' ? 'before' : 'after', lighting: q.get('lighting') === 'dusk' ? 'dusk' : undefined, pack: q.get('pack') || undefined }, { zh: '街道样板 · 阶段1', en: 'Street sample · stage 1' });
    else if (scene === 'ride') await this.ride({ from: q.get('from') || 'XL', to: q.get('to') || 'CJC' });
    else if (scene === 'platform') await this.platform({ station, arrival: (q.get('arrival') as any) || 'train', direction: 1 });
    else if (scene === 'concourse') await this.concourse({ station, arrival: (q.get('arrival') as any) || 'escalator', exitRef: q.get('exit') || undefined, direction: 1 });
    else if (scene === 'city' || scene === 'shop') {
      const raw = await fetch(`/content/stations/${station}.json`).then((r) => r.json());
      const ex = (raw.exits as any[]).find((e) => (q.get('exit') ? e.ref === q.get('exit') : e.scene && e.status === 'open'));
      if (!ex?.spawn) return false;
      await this.api.exit(station, ex.ref).catch(() => null); // obtain visit token when possible
      if (scene === 'city') await this.city({ station, exitRef: ex.ref, spawn: ex.spawn });
      else await this.shop({ station, shopId: q.get('shop') || raw.shops?.[0]?.id, exitRef: ex.ref, spawn: ex.spawn });
    } else return false;
    const cam = q.get('cam');
    if (cam) {
      const [x, z, hd, pitch, eye] = cam.split(',').map(Number);
      if (eye) this.player.opts.eyeHeight = eye;
      this.player.teleport(x, -z, (-hd * Math.PI) / 180, ((pitch || 0) * Math.PI) / 180);
    }
    (window as any).__gzl1Ready = true;
    return true;
  }

  private applySettings() {
    const s = this.store.settings;
    this.player.opts.sensitivity = s.sensitivity;
    this.player.opts.invertY = s.invertY;
    this.player.opts.headBob = s.headBob;
    if (this.engine.quality !== s.quality) this.engine.setQuality(s.quality);
    this.assets.anisotropy = this.engine.maxAnisotropy;
  }

  /** Called before shader warmup / first render, never while a scene is being played. */
  private finalizeRenderBudget(scene: Scene) {
    limitPointLights(scene, 8);
    applyRenderBudget(scene, this.engine.preset.shadowMapSize, this.engine.maxAnisotropy);
  }

  // ------------------------------------------------------------------ navigation
  title() {
    this.ui.showHud(false);
    this.ui.closeAll();
    const loc = this.store.location;
    openTitle(this.ui, {
      line: this.line,
      hasContinue: !!loc,
      onStart: () => this.openLineMap(true, 'XL'),
      onContinue: () => {
        if (!loc) return;
        const direction = loc.direction ?? 1;
        if (this.line.stations.some(s => s.key === loc.station && s.explorable)) { void this.stationworld(loc.station, loc.scene === 'city' || loc.scene === 'shop' ? 'street' : 'platform'); return; }
        if (loc.scene === 'ride' || loc.scene === 'platform') this.platform({ station: loc.station, arrival: 'train', direction });
        else if ((loc.scene as string) === 'concourse') this.concourse({ station: loc.station, arrival: 'escalator', direction });
        else this.platform({ station: loc.station, arrival: 'escalator', direction });
      },
    });
  }

  /**
   * Switch scenes. `onEntered` runs only once the new scene is live, so dropped (busy) or failed
   * transitions never touch the saved location or analytics. Resolves true when the switch happened.
   */
  private async go<K extends SceneId>(id: K, params: SceneParams[K], title: { zh: string; en: string } | null, onEntered?: () => void): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true;
    this.ui.closeAll();
    // the previous scene keeps running while the next one loads; remember what to restore if loading fails
    const savedItems = this.interactor.all();
    const savedHud = this.ui.hudState();
    let next: GameScene<K> | null = null;
    try {
      await this.ui.fade(1, 320);
      this.ui.showLoading(title);
      this.ui.showHud(false);
      const factory = await REGISTRY[id]();
      next = factory(this.ctx) as GameScene<K>;
      this.interactor.clear();
      await next.load(params, (f, label) => this.ui.loadingProgress(f, label));
      const prev = this.current;
      prev?.leave();
      this.current = next;
      this.engine.setScene(next.scene);
      next.enter();
      this.finalizeRenderBudget(next.scene);
      prev?.dispose();
      onEntered?.();
      // compile shaders before revealing to avoid a first-frame hitch
      await (this.engine.renderer as any).compileAsync?.(next.scene, this.engine.camera).catch?.(() => {});
      this.engine.render();
      this.ui.hideLoading();
      await this.ui.fade(0, 520);
      return true;
    } catch (e) {
      console.error(e);
      // not switched (chunk import, factory or load failed): next is null or half built
      if (next !== this.current) {
        try {
          next?.dispose();
        } catch {
          /* half-built scene */
        }
        // back to the scene the player is still standing in
        this.interactor.clear();
        for (const it of savedItems) this.interactor.add(it);
        if (this.current && savedHud.on) this.ui.showHud(true, savedHud.mode);
      }
      this.ui.hideLoading();
      await this.ui.fade(0, 200);
      this.ui.toast(t('error'), 'warn', 6000);
      if (!this.current) this.title();
      return false;
    } finally {
      this.busy = false;
    }
  }

  private stationName(key: string) {
    return this.line.stations.find((s) => s.key === key)?.name ?? { zh: key, en: key };
  }

  world(station: string, start: 'platform' | 'street' = 'platform'): Promise<boolean> {
    return this.go('world', { station, start }, { zh: '陈家祠站 · 连续世界试点', en: 'Chen Clan Academy · continuous world' });
  }

  xlworld(station: string, start: 'platform' | 'street' = 'platform'): Promise<boolean> {
    return this.go('xlworld', { station, start }, { zh: '西塱站 · 连续世界', en: 'Xilang · continuous world' });
  }
  stationworld(station: string, start: 'platform' | 'street' = 'platform'): Promise<boolean> {
    // Xilang keeps the original platform/concourse scenes; never resurrect the broken
    // StationWorld rebuild from a stale Continue location or deep link.
    return this.go('stationworld', { station, start }, { zh: this.stationName(station).zh + '站', en: this.stationName(station).en + ' · station world' });
  }

  async ride(p: SceneParams['ride']): Promise<boolean> {
    return this.go('ride', p, { zh: '1号线 列车', en: 'Line 1 train' }, () => this.entered('ride', p));
  }

  /** Saved location + analytics once a ride or platform scene is live (normal load or handoff). */
  private entered<K extends SceneId>(id: K, params: SceneParams[K]) {
    if (id === 'ride') {
      const p = params as SceneParams['ride'];
      const order = (k: string) => this.line.stations.find((s) => s.key === k)?.order ?? 0;
      this.store.setLocation({ scene: 'ride', station: p.from, direction: p.direction ?? (p.to && order(p.to) < order(p.from) ? -1 : 1) });
      this.api.track('ride_start', { stationKey: p.from, id: p.to });
    } else if (id === 'platform') {
      const p = params as SceneParams['platform'];
      this.store.setLocation({ scene: 'platform', station: p.station, direction: p.direction });
      this.api.track('arrive', { stationKey: p.station });
    } else if (id === 'concourse') {
      // Continue comes back to this concourse (store.ts belongs to the city work; the saved value is plain JSON)
      const p = params as SceneParams['concourse'];
      this.store.setLocation({ scene: 'concourse' as Location['scene'], station: p.station, direction: p.direction });
    }
  }

  prepare<K extends SceneId>(id: K, params: SceneParams[K]): Prepared<K> {
    const h = new PreparedScene(id, params);
    h.ready = (async () => {
      try {
        const factory = await REGISTRY[id]();
        const sc = factory(this.ctx) as GameScene<K>;
        await sc.load(params, () => {});
        this.finalizeRenderBudget(sc.scene);
        // compile now so the swap itself has no shader hitch
        if (h.state === 'loading') await (this.engine.renderer as any).compileAsync?.(sc.scene, this.engine.camera)?.catch?.(() => {});
        if (h.state !== 'loading') {
          sc.dispose(); // discarded while loading
          return false;
        }
        h.scene = sc;
        h.state = 'ready';
        return true;
      } catch (e) {
        console.error(e);
        if (h.state === 'loading') h.state = 'failed';
        return false;
      }
    })();
    return h;
  }

  async handoff(p: Prepared, opts: { blink?: boolean; before?: () => void } = {}): Promise<boolean> {
    const h = p as PreparedScene<SceneId>;
    if (this.busy || h.state !== 'ready' || !h.scene) return false;
    this.busy = true;
    try {
      if (opts.blink) await this.ui.fade(1, 260);
      if (h.state !== 'ready' || !h.scene) {
        // discarded during the blink: uncover the scene that is still current
        if (opts.blink) await this.ui.fade(0, 200);
        return false;
      }
      opts.before?.();
      this.ui.closeAll();
      const prev = this.current;
      const next = h.scene;
      h.state = 'used';
      prev?.leave();
      this.interactor.clear();
      this.current = next;
      this.engine.setScene(next.scene);
      next.enter();
      this.finalizeRenderBudget(next.scene);
      prev?.dispose();
      // 切站后释放渲染列表 / 阴影缓存，避免每切一次站多占显存
      try { this.engine.releaseGpuCaches(); } catch (e) { console.warn('[app] 释放显存失败', e); }
      // 长期不用的模型/贴图缓存一并淘汰，避免连续切站后显存只涨不落
      try { this.ctx.assets.evictIdle(); } catch (e) { console.warn('[app] 缓存淘汰失败', e); }
      this.entered(h.id, h.params);
      this.engine.render();
      if (opts.blink) await this.ui.fade(0, 360);
      return true;
    } catch (e) {
      console.error(e);
      await this.ui.fade(0, 200);
      return false;
    } finally {
      this.busy = false;
    }
  }

  discard(p: Prepared | null | undefined) {
    const h = p as PreparedScene<SceneId> | null | undefined;
    if (!h || h.state === 'used' || h.state === 'discarded') return;
    const was = h.state;
    h.state = 'discarded';
    if (was === 'ready' && h.scene && h.scene !== this.current) h.scene.dispose();
    h.scene = null;
  }

  /** Back from the street: down the exit passage into the concourse (gates, then the escalator down). */
  async enterStation(station: string) {
    const loc = this.store.location;
    const exitRef = loc && loc.station === station ? loc.exitRef : undefined;
    await this.concourse({ station, arrival: 'exit', exitRef, direction: 1 });
  }

  async concourse(p: SceneParams['concourse']): Promise<boolean> {
    return this.go('concourse', p, this.stationName(p.station), () => this.entered('concourse', p));
  }

  async platform(p: SceneParams['platform']): Promise<boolean> {
    return this.go('platform', p, this.stationName(p.station), () => this.entered('platform', p));
  }

  private exiting = false;

  async tryExit(station: string, ref: string, opts?: { gate?: boolean }): Promise<ExitResult> {
    const from = this.current;
    const r = await this.api.exit(station, ref);
    this.api.track('exit_attempt', { stationKey: station, ref });
    if (r.open && r.spawn && !this.exiting) {
      this.exiting = true;
      // walk out through the fare gates (tap the card), then up to the street; give up if the player has moved on
      const still = () => !this.busy && this.current === from;
      setTimeout(async () => {
        try {
          if (!still()) return;
          if (opts?.gate !== false) await tapGate(this.ui, { mode: 'out', stationName: this.stationName(station), exitRef: r.ref, leadsTo: r.leadsTo });
          if (!still()) return;
          await this.stationworld(station, 'street');
        } finally {
          this.exiting = false;
        }
      }, 250);
    }
    return r;
  }

  async city(p: SceneParams['city']) {
    const n = this.stationName(p.station);
    const ok = await this.go('city', p, { zh: `${n.zh} · ${p.exitRef} 出口`, en: `${n.en} · Exit ${p.exitRef}` }, () => {
      this.store.setLocation({ scene: 'city', station: p.station, exitRef: p.exitRef });
      this.api.track('scene_enter', { stationKey: p.station, ref: p.exitRef });
    });
    if (ok && visitReward(p.station)) this.ui.toast(t('rewardVisit'), 'ok', 5000);
  }

  async shop(p: SceneParams['shop']) {
    if (this.busy) return;
    if (!p.spawn) {
      // callers outside the city scene (debug routes, console) may not know the street spawn; the API strips it
      const raw = await fetch(`/content/stations/${encodeURIComponent(p.station)}.json`).then((r) => r.json()).catch(() => null);
      const ex = raw?.exits?.find((e: any) => e.ref === p.exitRef);
      if (!ex?.spawn) return;
      p = { ...p, spawn: ex.spawn };
    }
    const st = await this.api.station(p.station);
    const shop = st.shops.find((s) => s.id === p.shopId);
    await this.go('shop', p, shop ? shop.name : null, () => {
      this.store.setLocation({ scene: 'shop', station: p.station, exitRef: p.exitRef, shopId: p.shopId });
    });
  }

  openLineMap(choose: boolean, from?: string) {
    const loc = this.store.location;
    const current = from ?? loc?.station ?? 'XL';
    openLineMap(this.ui, {
      line: this.line,
      current,
      choose,
      onChoose: (dest) => {
        if (dest === current) {
          if (this.line.stations.some(s => s.key === dest && s.explorable)) { void this.stationworld(dest); return; }
          this.platform({ station: dest, arrival: 'train', direction: 1 });
          return;
        }
        this.ride({ from: current, to: dest });
      },
    });
  }

  private passportLoading = false;

  async openPassport() {
    if (this.passportLoading) return;
    this.passportLoading = true;
    const keys = this.line.stations.filter((s) => s.explorable).map((s) => s.key);
    let pass: Awaited<ReturnType<ApiClient['passport']>>;
    let stations: Map<string, Awaited<ReturnType<ApiClient['station']>> | null>;
    try {
      pass = await this.api.passport(keys);
      stations = new Map(await Promise.all(keys.map(async (k) => [k, await this.api.station(k).catch(() => null)] as const)));
    } catch {
      this.ui.toast(t('error'), 'warn');
      return;
    } finally {
      this.passportLoading = false;
    }
    if (this.busy) return;
    openPassport(this.ui, {
      line: this.line,
      passport: pass,
      stations,
      onShare: (stamp) => {
        const st = stations.get(stamp.stationKey);
        const spot = st?.checkinSpots.find((c) => c.id === stamp.spotId);
        if (st && spot) openShare(this.ui, { api: this.api, stamp, station: st, spot, snapshot: null, created: false });
      },
    });
  }

  async checkin(stationKey: string, spotId: string, position: { x: number; y: number }) {
    if (!this.api.hasVisit(stationKey)) {
      this.ui.toast(t('needExit'), 'warn');
      return;
    }
    const snapshot = this.engine.snapshot(0.88);
    try {
      const st = await this.api.station(stationKey);
      const spot = st.checkinSpots.find((c) => c.id === spotId);
      if (!spot) throw new ApiError(404, 'not_found', 'spot');
      const r = await this.api.checkin(stationKey, spotId, position);
      this.api.track('checkin', { stationKey, id: spotId });
      this.ui.toast(r.created ? t('checkinDone') : t('checkinAlready'), r.created ? 'ok' : 'info');
      if (r.created) {
        earn(REWARD.checkin);
        this.ui.toast(t('rewardCheckin'), 'ok', 5000);
      }
      openShare(this.ui, { api: this.api, stamp: r, station: st, spot, snapshot, created: r.created });
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) this.ui.toast(t('needExit'), 'warn');
      else if (e instanceof ApiError && e.status === 400) this.ui.toast(t('checkinTooFar'), 'warn');
      else this.ui.toast(t('error'), 'warn');
    }
  }
}

