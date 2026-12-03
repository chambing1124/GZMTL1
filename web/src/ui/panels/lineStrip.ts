import { h } from '../dom';
import { i18n } from '../../core/i18n';
import type { LineInfo } from '../../api/types';

export interface LineStripOptions {
  current?: string;
  selected?: string;
  /** Only explorable stations are clickable. */
  onSelect?: (key: string) => void;
  showTransfers?: boolean;
}

/** Horizontal Line 1 diagram styled like the PSD header route strip. */
export function lineStrip(line: LineInfo, o: LineStripOptions = {}): HTMLElement {
  const stops = [...line.stations].sort((a, b) => a.order - b.order);
  return h(
    'div.linestrip',
    { role: 'list' },
    stops.map((s) => {
      const cls = ['ls-stop'];
      if (s.explorable) cls.push('explorable');
      if (s.key === o.current) cls.push('current');
      if (s.key === o.selected) cls.push('selected');
      const name = i18n.lang === 'zh' ? s.name.zh : s.name.en;
      return h(
        `button.${cls.join('.')}`,
        {
          type: 'button',
          role: 'listitem',
          disabled: !s.explorable || !o.onSelect,
          title: `${s.name.zh} ${s.name.en}`,
          dataset: { key: s.key },
          onclick: () => s.explorable && o.onSelect?.(s.key),
        },
        h('span.ls-name', name),
        h('span.ls-dot'),
        o.showTransfers !== false
          ? h(
              'span.ls-tr',
              s.transfers.slice(0, 3).map((n) => h('span.line-badge', { 'data-line': n }, n)),
            )
          : null,
      );
    }),
  );
}
