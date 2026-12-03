import { h, exitBadge, svg } from '../dom';
import { i18n, t, L } from '../../core/i18n';
import type { UI } from '../UI';
import type { ExitResult, Station } from '../../api/types';

/**
 * Exit directory board at the top of the escalator: every real exit with where it leads.
 * Choosing an exit asks the backend (real-exit rule). Only the right exit opens the street.
 */
export function openExitBoard(ui: UI, o: { station: Station; decide: (ref: string) => Promise<ExitResult> }) {
  let result: ExitResult | null = null;
  let pending: string | null = null;
  const statusChip = (s: Station['exits'][number]) => {
    if (s.status === 'closed') return h('span.chip.dim', t('exitClosed'));
    if (s.status === 'under_construction') return h('span.chip.dim', t('exitBuilding'));
    if (s.status === 'planned') return h('span.chip.dim', t('exitPlanned'));
    return null;
  };
  const handle = ui.modal((close) => {
    const st = o.station;
    const [nameA, nameB] = i18n.both(st.name);
    const arrow = svg('svg', { viewBox: '0 0 48 48', class: 'eb-arrow' }, svg('path', { d: 'M24 6l14 15h-9v21h-10V21h-9z', fill: 'currentColor' }));
    const exits = [...st.exits].sort((a, b) => a.ref.localeCompare(b.ref, 'en', { numeric: true }));
    return ui.panel(
      { zh: `${st.name.zh}站 · 出口信息`, en: `${st.name.en} Station · Exits` },
      [
        h(
          'div.eb-head',
          arrow,
          h('div', h('div.big', i18n.lang === 'zh' ? '出口 Exit' : 'Exit 出口'), h('div.en', `${nameA} · ${nameB}`)),
        ),
        h(
          'div.eb-grid',
          exits.map((e) => {
            const active = e.status === 'open';
            const [a, b] = i18n.both(e.leadsTo);
            return h(
              `button.eb-exit${active ? '' : '.inactive'}${result && result.ref === e.ref && result.open ? '.scene' : ''}`,
              {
                type: 'button',
                disabled: pending !== null,
                'aria-label': `${t('exit')} ${e.ref}: ${a}`,
                onclick: async () => {
                  pending = e.ref;
                  handle.rerender();
                  try {
                    const r = await o.decide(e.ref);
                    result = r;
                    if (r.open) {
                      close();
                      return;
                    }
                  } catch {
                    ui.toast(t('error'), 'warn');
                  } finally {
                    pending = null;
                  }
                  handle.rerender();
                },
              },
              exitBadge(e.ref, !active),
              h('div', h('div.to', a), h('div.to-en', b), statusChip(e)),
            );
          }),
        ),
        result && !result.open
          ? h('div.eb-result', { role: 'status' }, h('b', `${t('wrongExit')}`), h('br'), L(result.message))
          : null,
        pending ? h('div.eb-result.ok', { role: 'status' }, i18n.lang === 'zh' ? `正在前往 ${pending} 出口…` : `Heading to exit ${pending}…`) : null,
        h(
          'div.fine.eb-note',
          i18n.lang === 'zh'
            ? '出口与通往地点依据广州地铁站内导向信息与 OpenStreetMap 整理，如有变化以现场为准。'
            : 'Exit destinations are compiled from station signage and OpenStreetMap; on-site signage takes precedence.',
        ),
      ].filter(Boolean) as HTMLElement[],
      close,
      'exitboard',
    );
  });
  return handle;
}
