import type { TileBuilding, XY } from './tileTypes';

/** Baked by scripts/05_city_plan.py. All coordinates are station-local metres, east/north. */
export interface Outline { poly: XY[]; holes: XY[][] }
export interface CityLot extends TileBuilding {
  upper: Outline;
  crown: Outline;
  entry: [XY, XY];
  plant: XY;
}
export interface RegionalPlan {
  angle: number;
  bounds: [number, number, number, number];
  buildings: Array<[number, number, number, number, number, number]>;
  landmarks: Array<[number, number, number, number]>;
  water: Outline[];
  trees: Array<[number,number,number]>;
  bridges: Outline[];
  promenade: Outline[];
  roads: Outline[];
  park: Outline[];
}
export interface UrbanPlan {
  asphalt: Outline[];
  walks: Outline[];
  promenade: Outline[];
  gardens: Outline[];
  curbs: XY[][];
  shore: XY[][];
  markings: Array<{ road: number; pts: XY[] }>;
  crossings: Array<[number, number, number, number, number, number]>;
  bridges: number[];
  buildings: CityLot[];
  noProps: Outline[];
  region: RegionalPlan;
}
