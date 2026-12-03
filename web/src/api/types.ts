// Mirrors docs/API.md and docs/CONTENT.md. Keep in sync with the backend contract.
import type { L10n } from '../core/i18n';

export type Level = 'underground' | 'ground' | 'elevated';
export type ExitStatus = 'open' | 'closed' | 'under_construction' | 'planned';

export interface LineStation {
  key: string;
  name: L10n;
  order: number;
  explorable: boolean;
  level: Level;
  transfers: string[];
  xy: [number, number];
}
export interface Segment {
  from: string;
  to: string;
  km: number;
  runSec: number;
  surface: 'ground' | 'tunnel' | 'portal';
}
export interface Memory {
  id: string;
  year: string;
  title: L10n;
  body: L10n;
  segment?: string;
}
export interface LineInfo {
  id: string;
  name: L10n;
  colour: string;
  opened: string;
  stations: LineStation[];
  segments: Segment[];
  memories: Memory[];
  contentVersion?: string;
}

export interface Spawn {
  x: number;
  y: number;
  heading: number;
}
export interface Exit {
  ref: string;
  status: ExitStatus;
  leadsTo: L10n;
  scene: boolean;
  spawn?: Spawn; // only in local content; the API strips it
  osm?: [number, number] | null;
}
export interface InfoPoint {
  id: string;
  title: L10n;
  body: L10n;
  era?: string;
  x: number;
  y: number;
  anchor?: L10n;
}
export interface CheckinSpot {
  id: string;
  name: L10n;
  x: number;
  y: number;
  radius: number;
  stamp: { motif: L10n; colour: string };
}
export interface Landmark {
  id: string;
  name: L10n;
  x: number;
  y: number;
  built?: string;
  kind?: string;
  visual?: string;
}
export interface Product {
  id: string;
  shopId: string;
  name: L10n;
  desc: L10n;
  price: { amount: number; currency: string };
  images: string[];
  tags?: string[];
  kind?: 'goods' | 'dish';
  status: 'live' | 'placeholder' | 'hidden';
  buy: { cn: boolean; global: boolean };
}
export interface Shop {
  id: string;
  name: L10n;
  category: L10n;
  x: number;
  y: number;
  heading: number;
  facade: 'brick' | 'lingnan' | 'arcade' | 'modern';
  kind?: 'shop' | 'restaurant' | 'mall' | 'temple';
  realAddress: L10n;
  source?: string;
  products: Product[];
}
export interface Station {
  key: string;
  name: L10n;
  level: Level;
  platformType: 'island' | 'side';
  transfers: string[];
  intro: L10n;
  story: { title: L10n; body: L10n };
  tile: string;
  exits: Exit[];
  infoPoints: InfoPoint[];
  checkinSpots: CheckinSpot[];
  landmarks: Landmark[];
  shops: Shop[];
  sources: string[];
}

export interface ExitResult {
  ref: string;
  open: boolean;
  reason: 'scene' | 'no_scene' | 'closed' | 'under_construction' | 'planned';
  leadsTo: L10n;
  message: L10n;
  spawn?: Spawn;
  sceneId?: string;
  visitToken?: string;
  visitTokenExpiresAt?: string;
}

export interface Visitor {
  visitorId: string;
  token: string;
  nickname?: string;
  lang?: string;
  createdAt?: string;
}

export interface Stamp {
  id: string;
  serial: string;
  stationKey: string;
  spotId: string;
  createdAt: string;
  shareCode: string | null;
  shareUrl: string | null;
  cardUrl: string | null;
  local?: boolean;
}
export interface CheckinResult extends Stamp {
  created: boolean;
}
export interface Badge {
  id: string;
  name: L10n;
  earnedAt: string;
}
export interface Passport {
  visitor: { visitorId: string; nickname?: string; lang?: string };
  stamps: Stamp[];
  progress: { visited: number; total: number; stations: Record<string, boolean> };
  badges: Badge[];
}

export interface Commerce {
  disclosure: L10n;
  currencyRates: Record<string, number>;
  products: Array<Omit<Product, 'buy'> & { links: { cn: string | null; global: string | null } }>;
}

export type EventType =
  | 'session_start'
  | 'ride_start'
  | 'arrive'
  | 'exit_attempt'
  | 'scene_enter'
  | 'info_open'
  | 'checkin'
  | 'share'
  | 'shop_open'
  | 'product_view'
  | 'buy_click'
  | 'lang_switch';

// ---- v1.1: NPC dialogue + demo orders (docs/API.md v1.1)
export type NpcRole = 'staff' | 'clerk' | 'waiter' | 'owner' | 'chef' | 'guide' | 'tourist' | 'passerby';
export type NpcAction = 'open_exit_board' | 'open_line_map' | 'open_shop' | 'open_menu' | 'open_passport' | 'close' | null;
export interface DialogOption {
  label: L10n;
  next: string | null;
  action: NpcAction;
}
export interface DialogNode {
  text: L10n;
  options: DialogOption[];
}
export interface NpcDef {
  id: string;
  role: NpcRole;
  name: L10n;
  scene: 'platform' | 'concourse' | 'city' | 'shop';
  shopId: string | null;
  x: number;
  y: number;
  heading: number;
  /** optional anchor node name in the scene glb (e.g. NPC_Staff_01) that overrides x/y */
  anchor?: string;
  dialog?: { start: string; nodes: Record<string, DialogNode> };
}
export interface OrderItem {
  productId: string;
  name: L10n;
  qty: number;
  unitPrice: { amount: number; currency: string };
}
export interface Order {
  id: string;
  orderNo: string;
  shopId: string;
  items: OrderItem[];
  total: { amount: number; currency: string };
  status: string;
  createdAt: string;
  message: L10n;
  local?: boolean;
}
