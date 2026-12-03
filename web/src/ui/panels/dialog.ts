import { h, icon } from '../dom';
import { i18n, t, L } from '../../core/i18n';
import type { UI } from '../UI';
import type { NpcAction, NpcDef } from '../../api/types';

const ROLE: Record<string, { zh: string; en: string }> = {
  staff: { zh: '广州地铁 站务', en: 'Guangzhou Metro staff' },
  clerk: { zh: '店员', en: 'Shop staff' },
  waiter: { zh: '餐厅服务员', en: 'Restaurant staff' },
};

/**
 * Branching NPC conversation (visual-novel style bottom panel). Options either move to another node
 * or trigger an action that the scene handles (open exits, line map, shop, menu, passport).
 */
export function openDialog(ui: UI, npc: NpcDef, onAction: (a: Exclude<NpcAction, null>) => void) {
  if (!npc.dialog) return null;
  let node = npc.dialog.start;
  // number keys pick options
  const onKey = (e: KeyboardEvent) => {
    const k = Number(e.key);
    if (k >= 1 && k <= 9) handle.el.querySelectorAll<HTMLButtonElement>('.dialog-opt')[k - 1]?.click();
  };
  window.addEventListener('keydown', onKey);
  const handle = ui.modal(
    (close) => {
      const n = npc.dialog!.nodes[node];
      if (!n) {
        setTimeout(close, 0);
        return h('div');
      }
      const [nameA] = i18n.both(npc.name);
      return h(
        'section.dialog',
        { role: 'dialog', 'aria-label': nameA },
        h(
          'header.dialog-head',
          h('div.dialog-avatar', { dataset: { role: npc.role } }, npc.role === 'staff' ? h('span.line-badge.sm', '1') : icon('bag')),
          h('div', h('div.dialog-name', nameA), h('div.dialog-role', L(ROLE[npc.role]) || '')),
          h('button.icon-btn', { type: 'button', title: t('close'), 'aria-label': t('close'), onclick: close }, icon('close')),
        ),
        h('p.dialog-text', L(n.text)),
        h(
          'div.dialog-options',
          n.options.map((o, i) =>
            h(
              'button.dialog-opt',
              {
                type: 'button',
                onclick: () => {
                  if (o.action && o.action !== 'close') {
                    close();
                    onAction(o.action);
                    return;
                  }
                  if (o.action === 'close' || !o.next) {
                    close();
                    return;
                  }
                  node = o.next;
                  handle.rerender();
                },
              },
              h('span.dialog-num', String(i + 1)),
              L(o.label),
            ),
          ),
        ),
      );
    },
    { className: 'dialog-modal', onClose: () => window.removeEventListener('keydown', onKey) },
  );
  return handle;
}
