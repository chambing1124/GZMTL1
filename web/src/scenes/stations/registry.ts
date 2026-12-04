import * as THREE from 'three';
import { makeChenjiaci } from '../../world/cartoonLandmarks';
import { makeVilla, makeMartyrsGate, makeTianhuan, makeGuangxiao, makeXilangSteel } from '../../world/stationLandmarks';

/**
 * 每站的地标与街道断面数据。
 * 之后要把"每站一份建造代码"也搬到这里（stations/<KEY>.ts），StationWorld 只保留通用流程。
 */
export const LANDMARKS: Record<string, { build: () => THREE.Group; name: string; info: string }> = {
  CJC: { build: makeChenjiaci, name: '陈氏书院', info: '岭南宗祠建筑瑰宝：灰塑、木雕、石雕、砖雕与陶塑脊饰。' },
  XMK: { build: makeGuangxiao, name: '光孝寺', info: '广州最古老的佛寺之一，红墙绿瓦与七层塔。' },
  LSLY: { build: makeMartyrsGate, name: '烈士陵园纪念堂', info: '广州起义烈士陵园：石牌坊、红门与中轴纪念建筑。' },
  DSK: { build: makeVilla, name: '东山洋楼', info: '红砖清水墙、罗马柱与老榕树下的东山口。' },
  TYXL: { build: makeTianhuan, name: '天环广场', info: '双鱼造型玻璃穹顶与下沉式城市广场。' },
  XL: { build: makeXilangSteel, name: '广钢遗址', info: '西塱的工业记忆：红砖厂房、高炉与双烟囱。' },
};
export const STREET_LANDMARKS = LANDMARKS;

export const STREET_PROFILES: Record<string, { road: number; walk: number; tree: number; bay: number; setback: number; canopy: number; lamp: number }> = {
  CJC: { road: 11, walk: 1.8, tree: 9, bay: 12, setback: 0.1, canopy: 0.68, lamp: 12 }, XMK: { road: 14, walk: 2.2, tree: 10, bay: 14, setback: 0.35, canopy: 0.72, lamp: 14 },
  LSLY: { road: 16, walk: 3.2, tree: 12, bay: 15, setback: 0.5, canopy: 0.78, lamp: 15 }, DSK: { road: 12.5, walk: 3.0, tree: 10, bay: 13, setback: 0.25, canopy: 0.75, lamp: 13 },
  TYXL: { road: 24, walk: 4.5, tree: 14, bay: 18, setback: 1.2, canopy: 0.58, lamp: 20 }, XL: { road: 18, walk: 4.0, tree: 13, bay: 16, setback: 0.6, canopy: 0.85, lamp: 16 },
};
export const STREET_PROFILES_TABLE = STREET_PROFILES;
