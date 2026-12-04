import { detectQuality, type Quality as DetectedQuality } from '../core/quality';
import { Emitter } from '../core/events';
import type { Lang } from '../core/i18n';
import type { Quality } from '../core/Engine';

export interface Settings {
  lang: Lang;
  quality: Quality;
  sensitivity: number;
  invertY: boolean;
  headBob: boolean;
  /** street lighting: auto = clear day in ordinary districts, dusk HDRI in the Pearl River CBD */
  cityLook: 'auto' | 'day' | 'dusk';
}

/** Where the player is, persisted so "Continue" can resume. */
export interface Location {
  scene: 'ride' | 'platform' | 'city' | 'shop';
  station: string;
  exitRef?: string;
  shopId?: string;
  /** travel direction on the platform / train: 1 towards 广州东站 (S track), -1 towards 西塱 (N track) */
  direction?: 1 | -1;
}

const LS_SETTINGS = 'gzl1.settings';
const LS_LOCATION = 'gzl1.location';

function defaultSettings(): Settings {
  const zh = (navigator.language || 'zh').toLowerCase().startsWith('zh');
  // 核显/软件渲染由 GPU 检测决定，避免默认值覆盖引擎的检测结果
  const detected = detectQuality();
  return { lang: zh ? 'zh' : 'en', quality: detected, sensitivity: 2.2, invertY: false, headBob: true, cityLook: 'auto' };
}

export class Store extends Emitter<{ settings: Settings; location: Location | null }> {
  settings: Settings;
  location: Location | null;

  constructor() {
    super();
    let s: Partial<Settings> = {};
    try {
      s = JSON.parse(localStorage.getItem(LS_SETTINGS) || '{}');
    } catch {
      /* ignore */
    }
    this.settings = { ...defaultSettings(), ...s };
    const q = new URLSearchParams(location.search).get('lang');
    if (q === 'zh' || q === 'en') this.settings.lang = q;
    try {
      this.location = JSON.parse(localStorage.getItem(LS_LOCATION) || 'null');
    } catch {
      this.location = null;
    }
  }

  update(patch: Partial<Settings>) {
    this.settings = { ...this.settings, ...patch };
    localStorage.setItem(LS_SETTINGS, JSON.stringify(this.settings));
    this.emit('settings', this.settings);
  }

  setLocation(loc: Location | null) {
    this.location = loc;
    if (loc) localStorage.setItem(LS_LOCATION, JSON.stringify(loc));
    else localStorage.removeItem(LS_LOCATION);
    this.emit('location', loc);
  }
}
