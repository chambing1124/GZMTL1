import { h } from '../dom';
import { i18n, t } from '../../core/i18n';
import type { UI } from '../UI';
import type { LineInfo, Passport, Stamp, Station } from '../../api/types';
import { stampElement, fmtDate } from '../stamp';

const ALL_BADGES = [
  { id: 'first_stamp', name: { zh: '初次打卡', en: 'First stamp' } },
  { id: 'xiguan_walker', name: { zh: '西关行者', en: 'Xiguan Walker' } },
  { id: 'dongshan_dreamer', name: { zh: '东山寻梦', en: 'Dongshan Dreamer' } },
  { id: 'line1_complete', name: { zh: '一号线全程', en: 'Line 1 Complete' } },
];

/** Stamp book: one page per explorable station, badges, progress. */
export function openPassport(ui: UI, o: { line: LineInfo; passport: Passport; stations: Map<string, Station | null>; onShare: (s: Stamp) => void }) {
  return ui.modal((close) => {
    const p = o.passport;
    const pct = p.progress.total ? (p.progress.visited / p.progress.total) * 100 : 0;
    const order = o.line.stations.filter((s) => s.explorable).sort((a, b) => a.order - b.order);
    const earned = new Set(p.badges.map((b) => b.id));
    return ui.panel(
      { zh: '1号线 城市记忆护照', en: 'Line 1 City Memories Passport' },
      [
        h(
          'div.pp-progress',
          h('div', h('div.fine', t('stampsProgress')), h('div.pp-count', `${p.progress.visited} / ${p.progress.total}`)),
          h('div.pp-bar', h('div', { style: { width: pct + '%' } })),
        ),
        h(
          'div.pp-grid',
          order.map((ls) => {
            const st = o.stations.get(ls.key);
            const stamp = p.stamps.find((s) => s.stationKey === ls.key);
            const spot = st?.checkinSpots.find((c) => c.id === stamp?.spotId) ?? st?.checkinSpots[0];
            const [a, b] = i18n.both(ls.name);
            return h(
              `div.pp-page${stamp ? '' : '.empty'}`,
              h('div.st', a),
              h('div.st-en', b),
              h(
                'div.pp-stamp',
                st && spot ? stampElement({ station: st, spot, date: stamp ? fmtDate(stamp.createdAt) : '', serial: stamp?.serial, empty: !stamp, size: 150 }) : null,
              ),
              stamp
                ? h('div.meta', `${t('serial')} ${stamp.serial}`, h('br'), fmtDate(stamp.createdAt), stamp.local ? h('span', ' · ', i18n.lang === 'zh' ? '本机' : 'local') : null)
                : h('div.meta', t('notStamped'), spot ? h('br') : null, spot ? (i18n.lang === 'zh' ? `打卡点：${spot.name.zh}` : `Spot: ${spot.name.en}`) : null),
              stamp ? h('button.btn.paper', { type: 'button', onclick: () => { close(); o.onShare(stamp); } }, t('share')) : null,
            );
          }),
        ),
        h('div.section-label', t('badges')),
        h(
          'div.pp-badges',
          ALL_BADGES.map((b) => h(`div.pp-badge${earned.has(b.id) ? '.on' : ''}`, h('span.medal'), i18n.lang === 'zh' ? b.name.zh : b.name.en)),
        ),
        h(
          'p.fine',
          i18n.lang === 'zh'
            ? '打卡规则：从正确的出口出站后，走到街区里的打卡点即可盖章。每个打卡点每人一枚，编号按到访顺序生成。'
            : 'How it works: leave the station through the right exit, walk to the check-in spot in the street and collect the stamp. One stamp per spot; numbers follow the order of visits.',
        ),
      ],
      close,
      'passport',
    );
  });
}
