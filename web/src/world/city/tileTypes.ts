/** Shape of data/tiles/<KEY>.json produced by scripts/00_osm_process.py (metres, x east, y north). */
export type XY = [number, number];

export interface TileBuilding {
  id: number;
  name: string;
  btype: string;
  h: number;
  min_h: number;
  hsrc: 'tag' | 'est';
  area: number;
  poly: XY[];
  holes: XY[][];
  style: 'old_res' | 'res_tile' | 'commercial' | 'glass' | 'brick_red' | 'lingnan' | 'concrete' | 'canopy' | string;
  roof: string;
  levels: string;
  part: boolean;
}
export interface TileRoad {
  id: number;
  hw: string;
  name: string;
  w: number;
  bridge: boolean;
  layer: number;
  oneway: string;
  ramp0?: boolean;
  ramp1?: boolean;
  pts: XY[];
}
export interface TileArea {
  id: number;
  kind: string;
  name: string;
  poly: XY[];
  holes: XY[][];
}
export interface TileRail {
  id: number;
  name: string;
  service: string;
  pts: XY[];
}
export interface TileEntrance {
  id: number;
  x: number;
  y: number;
  ref: string;
  name: string;
}
export interface Tile {
  key: string;
  zh: string;
  en: string;
  lat: number;
  lon: number;
  style: 'suburb' | 'oldtown' | 'dongshan' | 'cbd' | string;
  origin_global: XY;
  half: number;
  buildings: TileBuilding[];
  roads: TileRoad[];
  rails: TileRail[];
  areas: TileArea[];
  entrances: TileEntrance[];
  pois: unknown[];
  attribution: string;
}
