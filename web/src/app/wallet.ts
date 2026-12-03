import { Emitter } from '../core/events';

/**
 * The player's game coins (feedback item 11): a starting purse, spent in restaurants, kept on this
 * device. Amounts are whole coins shown as ¥; no real payment is involved anywhere.
 */
const KEY = 'gzl1.wallet.v1';
export const START_COINS = 300;

interface Saved {
  coins: number;
  started: boolean;
  /** YYYY-MM-DD of the last daily bonus */
  lastDaily?: string;
  /** station keys already rewarded for a first visit */
  visited?: string[];
}

export const REWARD = { checkin: 50, visit: 100, daily: 30 };

function load(): Saved {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const v = JSON.parse(raw) as Partial<Saved>;
      if (typeof v.coins === 'number' && isFinite(v.coins))
        return { coins: Math.max(0, Math.round(v.coins)), started: !!v.started, lastDaily: v.lastDaily, visited: Array.isArray(v.visited) ? v.visited : [] };
    }
  } catch {
    /* private mode / bad json: start fresh */
  }
  return { coins: START_COINS, started: false, visited: [] };
}

let state = load();
/** true the first time this device starts the game (App shows the welcome toast) */
export const firstPurse = !state.started;
const bus = new Emitter<{ change: number }>();

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

export function coins() {
  return state.coins;
}

export function spend(n: number) {
  n = Math.round(n);
  if (!isFinite(n) || n <= 0) return false;
  if (n > state.coins) return false;
  state.coins -= n;
  state.started = true;
  save();
  bus.emit('change', state.coins);
  return true;
}

export function earn(n: number) {
  n = Math.round(n);
  if (!isFinite(n) || n <= 0) return;
  state.coins += n;
  state.started = true;
  save();
  bus.emit('change', state.coins);
}

/**
 * Claim the daily bonus once per local day.
 * Returns the coins granted (0 when already claimed today).
 */
export function claimDaily(now = new Date()) {
  const day = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  if (state.lastDaily === day) return 0;
  state.lastDaily = day;
  state.coins += REWARD.daily;
  state.started = true;
  save();
  bus.emit('change', state.coins);
  return REWARD.daily;
}

/** First time the player walks into this station's street: one-off reward. */
export function visitReward(key: string) {
  const seen = state.visited ?? (state.visited = []);
  if (seen.includes(key)) return 0;
  seen.push(key);
  state.coins += REWARD.visit;
  state.started = true;
  save();
  bus.emit('change', state.coins);
  return REWARD.visit;
}

export function markStarted() {
  if (state.started) return;
  state.started = true;
  save();
}

export function onCoins(fn: (n: number) => void) {
  return bus.on('change', fn);
}

// write the starting purse on the very first visit
try {
  if (!localStorage.getItem(KEY)) save();
} catch {
  /* ignore */
}
