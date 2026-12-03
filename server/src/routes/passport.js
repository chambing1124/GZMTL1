import { visitor } from '../auth.js';
import { explorable } from '../content.js';
import { stamp } from './checkins.js';

export function passport(app) {
  app.get('/api/v1/passport', async (req) => {
    const { visitorId, nickname, lang } = visitor(app, req);
    const stamps = app.db
      .prepare('SELECT * FROM checkins WHERE visitorId=? ORDER BY createdAt,rowid')
      .all(visitorId)
      .map((row) => stamp(app, row));
    const first = new Map();
    for (const s of stamps) if (!first.has(s.stationKey)) first.set(s.stationKey, s.createdAt);
    const keys = explorable(app.content).map((s) => s.key);
    const stations = Object.fromEntries(keys.map((key) => [key, first.has(key)]));
    const badges = [];
    function award(id, zh, en, earnedAt) {
      if (earnedAt) badges.push({ id, name: { zh, en }, earnedAt });
    }
    function completed(keys) {
      if (keys.length && keys.every((key) => first.has(key)))
        return keys
          .map((key) => first.get(key))
          .sort()
          .at(-1);
    }
    award('first_stamp', '首枚印章', 'First stamp', stamps[0]?.createdAt);
    award('xiguan_walker', '西关漫步者', 'Xiguan walker', completed(['CJC', 'XMK']));
    award('dongshan_dreamer', '东山追梦人', 'Dongshan dreamer', completed(['LSLY', 'DSK']));
    award('line1_complete', '一号线全线打卡', 'Line 1 complete', completed(keys));
    return {
      visitor: { visitorId, nickname, lang },
      stamps,
      progress: { visited: Object.values(stations).filter(Boolean).length, total: keys.length, stations },
      badges,
    };
  });
}
