import { h, icon } from '../dom';
import { i18n, t } from '../../core/i18n';
import type { UI } from '../UI';
import type { InfoPoint, Memory, Station } from '../../api/types';

/** Museum-label style culture card. Shows the primary language first and the other below. */
export function openInfo(ui: UI, o: { point: InfoPoint | Memory | { title: any; body: any; era?: string; year?: string }; station?: Station; kicker?: string; image?: string }) {
  return ui.modal((close) => {
    const p = o.point as any;
    const [ta, tb] = i18n.both(p.title);
    const [ba, bb] = i18n.both(p.body);
    const era = p.era || p.year || '';
    const paras = (s: string) => s.split(/\n+/).filter(Boolean).map((x) => h('p', x));
    return h(
      'article.paper-card',
      { role: 'dialog', 'aria-label': ta },
      h('button.icon-btn.paper-close', { type: 'button', title: t('close'), 'aria-label': t('close'), onclick: close }, icon('close')),
      h(
        'header.paper-head',
        era ? h('span.paper-era', era) : null,
        h('h2.paper-title', ta),
        h('div.paper-sub', tb),
      ),
      h('div.paper-body', o.image ? h('img', { src: o.image, alt: ta, style: { maxWidth: '100%' } }) : null, paras(ba), bb ? h('div.alt', paras(bb)) : null),
      h(
        'footer.paper-foot',
        h('span', o.kicker ?? (o.station ? `${o.station.name.zh} · ${o.station.name.en}` : t('memories'))),
        h('button.btn.paper', { type: 'button', onclick: close }, t('close')),
      ),
    );
  });
}
