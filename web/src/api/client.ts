import type {
  NpcDef,
  Order,
  CheckinResult,
  Commerce,
  EventType,
  ExitResult,
  LineInfo,
  Passport,
  Product,
  Stamp,
  Station,
  Visitor,
} from './types';
import type { L10n } from '../core/i18n';

const LS_VISITOR = 'gzl1.visitor';
const LS_LOCAL_STAMPS = 'gzl1.localStamps';
const SS_VISIT = 'gzl1.visitTokens';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Badge rules mirror docs/API.md so offline mode shows the same progress. */
const BADGES: Array<{ id: string; name: L10n; need: (s: Set<string>, total: string[]) => boolean }> = [
  { id: 'first_stamp', name: { zh: '初次打卡', en: 'First stamp' }, need: (s) => s.size >= 1 },
  { id: 'xiguan_walker', name: { zh: '西关行者', en: 'Xiguan Walker' }, need: (s) => s.has('CJC') && s.has('XMK') },
  { id: 'dongshan_dreamer', name: { zh: '东山寻梦', en: 'Dongshan Dreamer' }, need: (s) => s.has('LSLY') && s.has('DSK') },
  { id: 'line1_complete', name: { zh: '一号线全程', en: 'Line 1 Complete' }, need: (s, all) => all.length > 0 && all.every((k) => s.has(k)) },
];

/**
 * Backend client per docs/API.md with a static-content offline fallback:
 * if /api is unreachable the app keeps working from /content/*.json and localStorage.
 */
export class ApiClient {
  online = false;
  visitor: Visitor | null = null;
  private visitorReq: Promise<Visitor> | null = null;
  private visitTokens: Record<string, { token: string; exp: number }> = {};
  private queue: Array<Record<string, unknown>> = [];
  private flushTimer: number | null = null;
  private stationCache = new Map<string, Promise<Station>>();
  private lineCache: Promise<LineInfo> | null = null;
  private localCommerce: Promise<Commerce> | null = null;
  private lang = 'zh';

  constructor(private readonly base = '') {
    try {
      this.visitor = JSON.parse(localStorage.getItem(LS_VISITOR) || 'null');
      this.visitTokens = JSON.parse(sessionStorage.getItem(SS_VISIT) || '{}');
    } catch {
      /* ignore corrupt storage */
    }
    window.addEventListener('pagehide', () => this.flush(true));
  }

  // ------------------------------------------------------------------ transport
  private async req<T>(method: string, path: string, body?: unknown, opts: { auth?: boolean; raw?: Blob } = {}): Promise<T> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.raw) headers['Content-Type'] = opts.raw.type;
    if (opts.auth && this.visitor) headers.Authorization = `Bearer ${this.visitor.token}`;
    const res = await fetch(this.base + path, {
      method,
      headers,
      body: opts.raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
    if (res.status === 204) return undefined as T;
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('json') ? await res.json() : null;
    if (!res.ok) {
      const e = data?.error ?? {};
      throw new ApiError(res.status, e.code || 'internal', e.message || res.statusText);
    }
    return data as T;
  }

  /** Probe the backend once at startup. */
  async connect(): Promise<boolean> {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 2500);
      const r = await fetch(this.base + '/api/v1/health', { signal: ctl.signal });
      clearTimeout(timer);
      const ct = r.headers.get('content-type') || '';
      this.online = r.ok && ct.includes('json');
    } catch {
      this.online = false;
    }
    if (this.online && this.visitor) {
      // validate stored token
      try {
        await this.req('GET', '/api/v1/me', undefined, { auth: true });
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) this.setVisitor(null);
      }
    }
    return this.online;
  }

  private setVisitor(v: Visitor | null) {
    if (this.visitor?.visitorId !== v?.visitorId) {
      // server visit tokens are bound to one visitor; keep only offline ('local') ones
      for (const k of Object.keys(this.visitTokens)) if (this.visitTokens[k].token !== 'local') delete this.visitTokens[k];
      this.saveVisits();
    }
    this.visitor = v;
    if (v) localStorage.setItem(LS_VISITOR, JSON.stringify(v));
    else localStorage.removeItem(LS_VISITOR);
  }

  private saveVisits() {
    try {
      sessionStorage.setItem(SS_VISIT, JSON.stringify(this.visitTokens));
    } catch {
      /* storage full or disabled */
    }
  }

  async ensureVisitor(lang?: string): Promise<Visitor | null> {
    if (lang) this.lang = lang;
    if (!this.online) return null;
    if (this.visitor) return this.visitor;
    // boot and the first exit can both ask before the first POST returns: share it
    this.visitorReq ??= this.req<Visitor>('POST', '/api/v1/visitors', { lang: this.lang })
      .then((v) => {
        this.setVisitor(v);
        return v;
      })
      .finally(() => {
        this.visitorReq = null;
      });
    return this.visitorReq;
  }

  // ------------------------------------------------------------------ content
  line(): Promise<LineInfo> {
    if (!this.lineCache) {
      this.lineCache = (this.online
        ? this.req<LineInfo>('GET', '/api/v1/line').catch(() => fetchJson<LineInfo>('/content/line.json'))
        : fetchJson<LineInfo>('/content/line.json'));
      this.lineCache.catch(() => (this.lineCache = null));
    }
    return this.lineCache;
  }

  station(key: string): Promise<Station> {
    let p = this.stationCache.get(key);
    if (!p) {
      p = this.online
        ? this.req<Station>('GET', `/api/v1/stations/${encodeURIComponent(key)}`).catch(() => this.localStation(key))
        : this.localStation(key);
      p.catch(() => this.stationCache.delete(key));
      this.stationCache.set(key, p);
    }
    return p;
  }

  /** Local content with products resolved the same way the API does. */
  private async localStation(key: string): Promise<Station> {
    const raw = await fetchJson<any>(`/content/stations/${encodeURIComponent(key)}.json`);
    const com = await this.commerce();
    const byId = new Map(com.products.map((p) => [p.id, p]));
    raw.shops = (raw.shops || []).map((s: any) => ({
      ...s,
      products: (s.products || [])
        .map((id: string) => byId.get(id))
        .filter((p: any) => p && p.status !== 'hidden')
        .map((p: any) => toProduct(p)),
    }));
    return raw as Station;
  }

  commerce(): Promise<Commerce> {
    if (!this.localCommerce) {
      this.localCommerce = fetchJson<Commerce>('/content/commerce.json').catch(() => ({
        disclosure: { zh: '', en: '' },
        currencyRates: { CNY: 1 },
        products: [],
      }));
    }
    return this.localCommerce;
  }

  // ------------------------------------------------------------------ exit rule
  async exit(key: string, ref: string): Promise<ExitResult> {
    if (this.online) {
      // the visitor may not exist yet (creation failed or was rate limited at boot): retry now
      if (!this.visitor) await this.ensureVisitor().catch(() => null);
      for (let attempt = 0; ; attempt++) {
      try {
        const r = await this.req<ExitResult>('POST', `/api/v1/stations/${encodeURIComponent(key)}/exit`, { ref }, { auth: !!this.visitor });
        if (r.visitToken) {
          this.visitTokens[key] = { token: r.visitToken, exp: Date.parse(r.visitTokenExpiresAt || '') || Date.now() + 6 * 3600e3 };
          this.saveVisits();
        } else if (r.open) {
          // no visitor, so no server token: stamps for this visit are kept locally
          this.visitTokens[key] = { token: 'local', exp: Date.now() + 6 * 3600e3 };
          this.saveVisits();
        }
        return r;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          // stale visitor (e.g. the server database was reset): make a new one and ask once more
          this.setVisitor(null);
          if (attempt === 0) {
            await this.ensureVisitor().catch(() => null);
            continue;
          }
        }
        // a real answer from the server (404 exit, 429, 400...) is final; only network errors and 5xx go local
        if (e instanceof ApiError && e.status < 500) throw e;
        break;
      }
      }
    }
    return this.localExit(key, ref);
  }

  private async localExit(key: string, ref: string): Promise<ExitResult> {
    const raw = await fetchJson<any>(`/content/stations/${encodeURIComponent(key)}.json`);
    const exits: any[] = raw.exits || [];
    const ex = exits.find((e) => e.ref.toUpperCase() === ref.toUpperCase());
    if (!ex) throw new ApiError(404, 'not_found', 'exit not found');
    const good = exits.filter((e) => e.status === 'open' && e.scene).map((e) => e.ref);
    if (ex.status === 'open' && ex.scene) {
      this.visitTokens[key] = { token: 'local', exp: Date.now() + 6 * 3600e3 };
      this.saveVisits();
      return {
        ref: ex.ref,
        open: true,
        reason: 'scene',
        leadsTo: ex.leadsTo,
        message: { zh: `${ex.ref} 出口 · ${ex.leadsTo.zh}`, en: `Exit ${ex.ref} · ${ex.leadsTo.en}` },
        spawn: ex.spawn,
        sceneId: key,
        visitToken: 'local',
      };
    }
    const reason = ex.status === 'open' ? 'no_scene' : ex.status;
    const alt = good.join(' / ');
    const pre: Record<string, L10n> = {
      no_scene: { zh: '该出口外部场景暂未开放', en: "this exit's street scene is not open yet" },
      closed: { zh: '该出口暂停使用', en: 'this exit is closed' },
      under_construction: { zh: '该出口正在建设中', en: 'this exit is under construction' },
      planned: { zh: '该出口尚在规划中', en: 'this exit is only planned' },
    };
    const p = pre[reason] || pre.no_scene;
    return {
      ref: ex.ref,
      open: false,
      reason,
      leadsTo: ex.leadsTo,
      message: {
        zh: `${ex.ref} 出口通往${ex.leadsTo.zh}，${p.zh}。请选择 ${alt} 出口。`,
        en: `Exit ${ex.ref} leads to ${ex.leadsTo.en}; ${p.en}. Please choose exit ${alt}.`,
      },
    };
  }

  hasVisit(key: string): boolean {
    const v = this.visitTokens[key];
    return !!v && v.exp > Date.now();
  }

  // ------------------------------------------------------------------ check-ins
  async checkin(stationKey: string, spotId: string, position: { x: number; y: number }): Promise<CheckinResult> {
    const vt = this.visitTokens[stationKey];
    if (this.online && this.visitor && vt && vt.token !== 'local') {
      return this.req<CheckinResult>('POST', '/api/v1/checkins', { stationKey, spotId, visitToken: vt.token, position }, { auth: true });
    }
    if (!vt) throw new ApiError(403, 'forbidden', 'visit token missing');
    return this.localCheckin(stationKey, spotId);
  }

  private localStamps(): Stamp[] {
    try {
      return JSON.parse(localStorage.getItem(LS_LOCAL_STAMPS) || '[]');
    } catch {
      return [];
    }
  }

  private localCheckin(stationKey: string, spotId: string): CheckinResult {
    const all = this.localStamps();
    const prev = all.find((s) => s.spotId === spotId);
    if (prev) return { ...prev, created: false };
    const n = all.filter((s) => s.stationKey === stationKey).length + 1;
    const s: Stamp = {
      id: 'local_' + spotId + '_' + Date.now().toString(36),
      serial: `L1-${stationKey}-L${String(n).padStart(5, '0')}`,
      stationKey,
      spotId,
      createdAt: new Date().toISOString(),
      shareCode: null,
      shareUrl: null,
      cardUrl: null,
      local: true,
    };
    all.push(s);
    localStorage.setItem(LS_LOCAL_STAMPS, JSON.stringify(all));
    return { ...s, created: true };
  }

  async uploadCard(checkinId: string, blob: Blob): Promise<string | null> {
    if (!this.online || checkinId.startsWith('local_')) return null;
    const r = await this.req<{ cardUrl: string }>('PUT', `/api/v1/checkins/${encodeURIComponent(checkinId)}/card`, undefined, { auth: true, raw: blob });
    return r.cardUrl;
  }

  async passport(explorableKeys: string[]): Promise<Passport> {
    let server: Passport | null = null;
    if (this.online && this.visitor) {
      try {
        server = await this.req<Passport>('GET', '/api/v1/passport', undefined, { auth: true });
      } catch {
        server = null;
      }
    }
    const local = this.localStamps();
    const stamps = [...(server?.stamps ?? []), ...local.filter((l) => !server?.stamps.some((s) => s.spotId === l.spotId))];
    const visited = new Set(stamps.map((s) => s.stationKey));
    const stations: Record<string, boolean> = {};
    for (const k of explorableKeys) stations[k] = visited.has(k);
    const sb = server?.badges ?? [];
    const badges = [
      ...sb,
      ...BADGES.filter((b) => b.need(visited, explorableKeys) && !sb.some((s) => s.id === b.id)).map((b) => ({ id: b.id, name: b.name, earnedAt: '' })),
    ];
    return {
      visitor: server?.visitor ?? { visitorId: this.visitor?.visitorId ?? 'local' },
      stamps,
      progress: { visited: explorableKeys.filter((k) => visited.has(k)).length, total: explorableKeys.length, stations },
      badges,
    };
  }

  // ------------------------------------------------------------------ commerce
  /** URL for a buy button; the backend logs the click and redirects to the stored shop link. */
  buyUrl(productId: string, ch: 'cn' | 'global', src: 'scene' | 'modal' | 'share' = 'modal'): string {
    const q = new URLSearchParams({ ch, src });
    if (this.visitor) q.set('v', this.visitor.visitorId);
    return `${this.base}/go/${encodeURIComponent(productId)}?${q}`;
  }

  /** Offline: resolve the raw link locally (no tracking). */
  async localLink(productId: string, ch: 'cn' | 'global'): Promise<string | null> {
    const com = await this.commerce();
    return com.products.find((p) => p.id === productId)?.links?.[ch] ?? null;
  }

  // ------------------------------------------------------------------ v1.1: NPCs + demo orders
  async npcs(key: string): Promise<NpcDef[]> {
    try {
      const r = this.online
        ? await this.req<{ npcs: NpcDef[] }>('GET', `/api/v1/stations/${encodeURIComponent(key)}/npcs`)
        : await fetchJson<{ npcs: NpcDef[] }>(`/content/npcs/${encodeURIComponent(key)}.json`);
      return r.npcs || [];
    } catch {
      try {
        return (await fetchJson<{ npcs: NpcDef[] }>(`/content/npcs/${encodeURIComponent(key)}.json`)).npcs || [];
      } catch {
        return [];
      }
    }
  }

  /** Demo order (restaurant menu / shop cart). Offline: computed locally, nothing is sent anywhere. */
  async order(shopId: string, items: Array<{ productId: string; qty: number }>, note?: string, products?: Product[]): Promise<Order> {
    if (this.online) {
      try {
        return await this.req<Order>('POST', '/api/v1/orders', { shopId, items, ...(note ? { note } : {}) }, { auth: !!this.visitor });
      } catch (e) {
        const missingRoute = e instanceof ApiError && e.status === 404 && e.message === 'resource not found';
        if (e instanceof ApiError && e.status < 500 && !missingRoute) throw e;
      }
    }
    const byId = new Map((products ?? []).map((p) => [p.id, p]));
    const lines = items.map((it) => {
      const p = byId.get(it.productId);
      return { productId: it.productId, name: p?.name ?? { zh: it.productId, en: it.productId }, qty: it.qty, unitPrice: p?.price ?? { amount: 0, currency: 'CNY' } };
    });
    const d = new Date();
    const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
    return {
      id: 'local_' + Date.now().toString(36),
      orderNo: `GZL1-${ymd}-L${String(Math.floor(Math.random() * 9000) + 1000)}`,
      shopId,
      items: lines,
      total: { amount: lines.reduce((a, l) => a + l.unitPrice.amount * l.qty, 0), currency: lines[0]?.unitPrice.currency ?? 'CNY' },
      status: 'demo_placed',
      createdAt: d.toISOString(),
      message: { zh: '这是演示订单，不会真实下单或扣款。', en: 'This is a demo order. Nothing is charged or delivered.' },
      local: true,
    };
  }

  // ------------------------------------------------------------------ analytics
  track(type: EventType, data: { stationKey?: string; ref?: string; id?: string } = {}) {
    const ev: Record<string, unknown> = { type, ...data, t: Date.now() };
    if (typeof data.id === 'string') ev.id = data.id.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64) || undefined;
    this.queue.push(ev);
    if (this.queue.length >= 20) this.flush();
    else if (this.flushTimer === null) this.flushTimer = window.setTimeout(() => this.flush(), 4000);
  }

  flush(beacon = false) {
    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (!this.online || this.queue.length === 0) {
      this.queue.length = Math.min(this.queue.length, 200);
      return;
    }
    const events = this.queue.splice(0, 50);
    const body = JSON.stringify({ events });
    if (beacon && !this.visitor && navigator.sendBeacon) {
      navigator.sendBeacon(this.base + '/api/v1/events', new Blob([body], { type: 'application/json' }));
      return;
    }
    fetch(this.base + '/api/v1/events', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(this.visitor ? { Authorization: `Bearer ${this.visitor.token}` } : {}),
      },
      body,
      keepalive: true,
    }).catch(() => {
      /* analytics are best effort */
    });
  }
}

async function fetchJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new ApiError(r.status, 'not_found', `${url} ${r.status}`);
  return r.json() as Promise<T>;
}

function toProduct(p: any): Product {
  const { links, ...rest } = p;
  return { ...rest, buy: { cn: !!links?.cn, global: !!links?.global } };
}
