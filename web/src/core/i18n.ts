import { Emitter } from './events';

export type Lang = 'zh' | 'en';
export interface L10n {
  zh: string;
  en: string;
}

const DICT = {
  appTitle: { zh: '1号线 · 城市记忆', en: 'Line 1 · City Memories' },
  appSub: { zh: '广州地铁1号线 第一视角城市漫游', en: 'A first-person journey along Guangzhou Metro Line 1' },
  start: { zh: '开始乘车', en: 'Board the train' },
  continue: { zh: '继续旅程', en: 'Continue' },
  loading: { zh: '加载中', en: 'Loading' },
  offline: { zh: '离线模式：打卡记录仅保存在本机', en: 'Offline mode: stamps are saved on this device only' },
  pressE: { zh: '按 E', en: 'Press E' },
  tap: { zh: '点击', en: 'Tap' },
  read: { zh: '查看', en: 'Read' },
  checkin: { zh: '打卡', en: 'Check in' },
  enterShop: { zh: '进店看看', en: 'Enter shop' },
  talk: { zh: '交谈', en: 'Talk' },
  menu: { zh: '菜单', en: 'Menu' },
  placeOrder: { zh: '下单', en: 'Place order' },
  orderPlaced: { zh: '已下单', en: 'Order placed' },
  coins: { zh: '游戏币', en: 'Coins' },
  balance: { zh: '余额', en: 'Balance' },
  insufficientCoins: { zh: '游戏币不够了', en: 'Not enough coins' },
  seat: { zh: '入座等餐', en: 'Take a seat' },
  enjoying: { zh: '慢慢享用', en: 'Enjoy your meal' },
  standUp: { zh: '起身', en: 'Stand up' },
  served: { zh: '上菜了', en: 'Your food is served' },
  mealDone: { zh: '食得开心，欢迎再来', en: 'Hope you enjoyed it. Come again!' },
  welcomePurse: { zh: '开局赠送 300 游戏币，可在街边饭店点单', en: 'You start with 300 coins to spend in street restaurants' },
  rewardDaily: { zh: '每日签到 +30 游戏币', en: 'Daily bonus +30 coins' },
  rewardVisit: { zh: '首次到站 +100 游戏币', en: 'First visit +100 coins' },
  rewardCheckin: { zh: '打卡奖励 +50 游戏币', en: 'Check-in bonus +50 coins' },
  total: { zh: '合计', en: 'Total' },
  chooseExit: { zh: '查看出口', en: 'Exits' },
  board: { zh: '上车', en: 'Board' },
  backToStation: { zh: '返回车站', en: 'Back to station' },
  leaveShop: { zh: '离开店铺', en: 'Leave shop' },
  inspect: { zh: '细看', en: 'Inspect' },
  close: { zh: '关闭', en: 'Close' },
  back: { zh: '返回', en: 'Back' },
  map: { zh: '线路图', en: 'Line map' },
  passport: { zh: '打卡护照', en: 'Passport' },
  settings: { zh: '设置', en: 'Settings' },
  help: { zh: '操作说明', en: 'Controls' },
  language: { zh: '语言', en: 'Language' },
  quality: { zh: '画质', en: 'Quality' },
  qLow: { zh: '流畅', en: 'Low' },
  qMedium: { zh: '标准', en: 'Medium' },
  qHigh: { zh: '高清', en: 'High' },
  cityLight: { zh: '街区光照', en: 'Street lighting' },
  lightAuto: { zh: '按街区', en: 'By district' },
  day: { zh: '晴天', en: 'Daylight' },
  dusk: { zh: '黄昏', en: 'Dusk' },
  sensitivity: { zh: '视角灵敏度', en: 'Look sensitivity' },
  invertY: { zh: '反转上下视角', en: 'Invert look Y' },
  headBob: { zh: '行走晃动', en: 'Head bob' },
  nextStation: { zh: '下一站', en: 'Next station' },
  arriving: { zh: '即将到达', en: 'Arriving at' },
  thisStation: { zh: '本站', en: 'This station' },
  terminus: { zh: '终点站', en: 'Terminus' },
  towards: { zh: '开往', en: 'Towards' },
  destination: { zh: '选择目的站', en: 'Choose your destination' },
  depart: { zh: '出发', en: 'Depart' },
  explorable: { zh: '可出站探索', en: 'Explorable' },
  transferTo: { zh: '换乘', en: 'Transfer' },
  exit: { zh: '出口', en: 'Exit' },
  exitsTitle: { zh: '出口信息', en: 'Exit information' },
  exitClosed: { zh: '暂停使用', en: 'Closed' },
  exitBuilding: { zh: '建设中', en: 'Under construction' },
  exitPlanned: { zh: '规划中', en: 'Planned' },
  exitScene: { zh: '可出站', en: 'Street scene' },
  exitNoScene: { zh: '未开放场景', en: 'No scene yet' },
  stamped: { zh: '已打卡', en: 'Stamped' },
  notStamped: { zh: '未打卡', en: 'Not yet' },
  share: { zh: '分享', en: 'Share' },
  download: { zh: '保存图片', en: 'Save image' },
  copyLink: { zh: '复制链接', en: 'Copy link' },
  copied: { zh: '已复制', en: 'Copied' },
  longPressSave: { zh: '长按图片即可保存', en: 'Long-press the image to save it' },
  serial: { zh: '编号', en: 'No.' },
  sponsored: { zh: '推广', en: 'Sponsored' },
  buyCn: { zh: '国内购买', en: 'Buy in China' },
  buyGlobal: { zh: '海外直购', en: 'Ship worldwide' },
  linkSoon: { zh: '链接即将上线', en: 'Link coming soon' },
  realAddress: { zh: '实体店地址', en: 'Visit in person' },
  products: { zh: '店内好物', en: 'In the shop' },
  stampsProgress: { zh: '已集章', en: 'Stamps collected' },
  badges: { zh: '徽章', en: 'Badges' },
  ctlMove: { zh: 'WASD / 方向键 移动，Shift 快走', en: 'WASD / arrow keys to move, Shift to walk faster' },
  ctlLook: { zh: '点击画面锁定鼠标，移动鼠标转动视角，Esc 释放', en: 'Click the view to lock the mouse and look around; Esc releases it' },
  ctlInteract: { zh: 'E / 回车 互动；N 跳到下一站；M 线路图；P 护照', en: 'E / Enter to interact; N next station; M line map; P passport' },
  ctlTouch: { zh: '触屏：左侧摇杆移动，右侧拖动转视角，点按钮互动', en: 'Touch: left stick to move, drag on the right to look, tap the button to interact' },
  doorsOpen: { zh: '车门已打开，请走出车厢', en: 'Doors open. Step off the train.' },
  findExit: { zh: '出站请乘扶梯上到站厅，按指引前往出口', en: 'To leave, ride the escalator up to the concourse and follow the signs to an exit' },
  wrongExit: { zh: '这个出口的街区场景暂未开放', en: "This exit's street scene is not open yet" },
  checkinDone: { zh: '打卡成功', en: 'Stamp collected' },
  checkinAlready: { zh: '这里已经打过卡了', en: 'Already stamped here' },
  checkinTooFar: { zh: '再走近一点才能打卡', en: 'Move closer to check in' },
  needExit: { zh: '请从正确出口出站后再打卡', en: 'Exit the station properly before checking in' },
  error: { zh: '出错了，请稍后再试', en: 'Something went wrong, please try again' },
  ride: { zh: '乘车中', en: 'On board' },
  skip: { zh: '快进', en: 'Skip' },
  jumpNext: { zh: '跳到下一站', en: 'Next station' },
  passing: { zh: '通过', en: 'Passing' },
  nextTrains: { zh: '列车到站', en: 'Next trains' },
  trainArriving: { zh: '列车进站', en: 'Arriving' },
  trainAtPlatform: { zh: '列车已到站', en: 'At the platform' },
  doorsClosing: { zh: '车门即将关闭', en: 'Doors closing' },
  trainLeaving: { zh: '列车出站', en: 'Departing' },
  boarded: { zh: '已上车，车门即将关闭', en: 'On board. The doors will close shortly.' },
  memories: { zh: '1号线记忆', en: 'Line 1 memories' },
  disclaimer: { zh: '场景依据 OpenStreetMap 数据与公开资料制作，为示意性还原。', en: 'Scenes are illustrative reconstructions based on OpenStreetMap data and public sources.' },
  osm: { zh: '地图数据 © OpenStreetMap 贡献者', en: 'Map data © OpenStreetMap contributors' },
  paused: { zh: '已暂停，点击画面继续', en: 'Paused. Click the view to continue' },
} satisfies Record<string, L10n>;

export type DictKey = keyof typeof DICT;

class I18n extends Emitter<{ change: Lang }> {
  lang: Lang = 'zh';
  set(lang: Lang) {
    if (lang === this.lang) return;
    this.lang = lang;
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    this.emit('change', lang);
  }
  /** UI dictionary lookup. */
  t(key: DictKey): string {
    return DICT[key][this.lang];
  }
  /** Content text lookup with fallback to the other language. */
  L(v: L10n | null | undefined): string {
    if (!v) return '';
    return v[this.lang] || v.zh || v.en || '';
  }
  /** [primary, secondary] for bilingual signage-style labels. */
  both(v: L10n): [string, string] {
    return this.lang === 'zh' ? [v.zh, v.en] : [v.en, v.zh];
  }
}

export const i18n = new I18n();
export const t = (k: DictKey) => i18n.t(k);
/** Both languages of a dictionary entry (for L10n values that must survive a language switch). */
export const tBoth = (k: DictKey): L10n => ({ zh: DICT[k].zh, en: DICT[k].en });
export const L = (v: L10n | null | undefined) => i18n.L(v);
