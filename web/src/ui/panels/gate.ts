import { h } from '../dom';
import { i18n, L, type L10n } from '../../core/i18n';
import type { UI } from '../UI';
import { chime } from '../../world/audio';

/**
 * Fare gate moment between platform and street: tap the Yang Cheng Tong card on the reader,
 * the flaps open, then the scene changes. Resolves when the player has tapped (or after a skip).
 */
export function tapGate(ui: UI, o: { mode: 'out' | 'in'; stationName: L10n; exitRef?: string; leadsTo?: L10n }): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (close: () => void) => {
      if (done) return;
      done = true;
      const el = document.querySelector('.gate');
      el?.classList.add('open');
      chime('open');
      setTimeout(() => {
        close();
        resolve();
      }, 900);
    };
    const handle = ui.modal(
      (close) => {
        const zh = i18n.lang === 'zh';
        const title = o.mode === 'out' ? (zh ? `出闸 · ${o.exitRef ?? ''} 出口` : `Exit gates · Exit ${o.exitRef ?? ''}`) : zh ? '进闸 · 返回站台' : 'Entry gates · back to the platform';
        const onKey = (e: KeyboardEvent) => {
          if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space') {
            window.removeEventListener('keydown', onKey);
            finish(close);
          }
        };
        window.addEventListener('keydown', onKey);
        return h(
          'section.gate-panel',
          { role: 'dialog', 'aria-label': title },
          h('div.gate-title', title),
          h('div.gate-sub', o.leadsTo ? L(o.leadsTo) : L(o.stationName)),
          h(
            'div.gate',
            h('div.gate-cab.l', h('div.gate-reader', h('span', zh ? '刷卡' : 'Tap')), h('div.gate-lamp')),
            h('div.gate-flap.l'),
            h('div.gate-flap.r'),
            h('div.gate-cab.r'),
          ),
          h(
            'button.btn.primary.gate-card',
            {
              type: 'button',
              onclick: () => {
                window.removeEventListener('keydown', onKey);
                finish(close);
              },
            },
            h('span.ytt', '羊城通'),
            zh ? '刷羊城通 / 乘车码（按 E）' : 'Tap your Yang Cheng Tong card (E)',
          ),
          h('p.fine', zh ? '如今进出站可以刷羊城通卡，也可以扫手机乘车码。' : 'Today riders tap a Yang Cheng Tong card or scan a QR ride code at the gates.'),
        );
      },
      { className: 'gate-modal', dismissable: false },
    );
    void handle;
  });
}
