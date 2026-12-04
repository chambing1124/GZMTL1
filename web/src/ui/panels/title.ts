import { h, lineBadge } from '../dom';
import { assetUrl } from '../../core/Assets';
import { i18n, t } from '../../core/i18n';
import type { UI } from '../UI';
import type { LineInfo } from '../../api/types';
import { lineStrip } from './lineStrip';

const LEDE = {
  zh: '1997 年，广州第一条地铁从芳村的西塱开出。三十年里，它穿过西关老城、东山洋楼，一路通到天河。如今承载几代人记忆的地面段即将入地。登上列车，在六座车站选对真实的出口，走进街巷，收集属于你的城市印章。',
  en: "In 1997 Guangzhou's first metro line left Xilang in Fangcun. For thirty years it has run beneath the old city of Xiguan and the villas of Dongshan to the towers of Tianhe. Its above-ground stretch, a part of the city's memory, is going underground. Board the train, pick the real exit at six stations, walk the streets and collect your stamps.",
};

export function openTitle(ui: UI, o: { line: LineInfo; hasContinue: boolean; onStart: () => void; onContinue: () => void }) {
  const handle = ui.modal(
    (close) => {
      const bg = h('div.title-bg', { style: { backgroundImage: `url('${assetUrl('/assets/renders/title.jpg')}')` } });
      const langBtn = (l: 'zh' | 'en', label: string) =>
        h(`button${i18n.lang === l ? '.on' : ''}`, { type: 'button', onclick: () => ui.store.update({ lang: l }) }, label);
      return h(
        'div.title',
        bg,
        h(
          'div.title-main',
          h('div.title-kicker', lineBadge('1', 'md'), h('span', i18n.lang === 'zh' ? '广州地铁 · GUANGZHOU METRO' : 'GUANGZHOU METRO · 广州地铁')),
          h('h1.title-h1', i18n.lang === 'zh' ? ['1号线', h('span.dot', ' · '), '城市记忆'] : ['Line 1', h('span.dot', ' · '), 'City Memories']),
          h('div.title-en', i18n.lang === 'zh' ? 'Line 1 · City Memories' : '1号线 · 城市记忆'),
          h('p.title-lede', LEDE[i18n.lang]),
          h(
            'div.title-cta',
            h('button.btn.primary', { type: 'button', onclick: () => o.onStart() }, t('start')),
            o.hasContinue ? h('button.btn', { type: 'button', onclick: () => { close(); o.onContinue(); } }, t('continue')) : null,
            h('button.btn.ghost', { type: 'button', onclick: () => ui.handlers.map() }, t('map')),
            h('button.btn.ghost', { type: 'button', onclick: () => ui.handlers.passport() }, t('passport')),
          ),
        ),
        h(
          'div.title-strip',
          lineStrip(o.line, { current: 'XL' }),
          h(
            'div.title-foot',
            h('div.title-lang', langBtn('zh', '中文'), langBtn('en', 'English')),
            h('div', `${t('disclaimer')}  ${t('osm')}`),
          ),
        ),
      );
    },
    { className: 'title-screen', dismissable: false },
  );
  return handle;
}
