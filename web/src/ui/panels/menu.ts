import { h, clear } from '../dom';
import { i18n, t, L } from '../../core/i18n';
import type { UI } from '../UI';
import type { Order, Product, Shop, Station } from '../../api/types';
import type { ApiClient } from '../../api/client';
import { productArt, priceLabel } from './shop';
import { coins, spend } from '../../app/wallet';

/** Restaurant menu with quantity steppers -> coin payment -> receipt. */
export function openMenu(
  ui: UI,
  o: {
    api: ApiClient;
    station: Station;
    shop: Shop;
    goods?: boolean;
    rates: Record<string, number>;
    /** called after the coins are spent, so the restaurant can serve the dishes */
    onOrder?: (order: Order, paid: number) => void;
  },
) {
  const dishes = o.shop.products.filter((p) => (p.kind ?? 'goods') === (o.goods ? 'goods' : 'dish'));
  const qty = new Map<string, number>();
  let receipt: Order | null = null;
  let paid = 0;
  let busy = false;
  let message = '';
  const total = () => dishes.reduce((a, p) => a + p.price.amount * (qty.get(p.id) ?? 0), 0);
  const handle = ui.modal((close) => {
    if (receipt) {
      const r = receipt;
      return ui.panel(
        { zh: '演示订单', en: 'Demo order' },
        [
          h(
            'div.receipt',
            h('div.row', h('b', L(o.shop.name)), h('span', r.orderNo)),
            h('div', new Date(r.createdAt).toLocaleString(i18n.lang === 'zh' ? 'zh-CN' : 'en-GB')),
            h('hr'),
            r.items.map((it) => h('div.row', h('span', `${L(it.name)} × ${it.qty}`), h('span', `¥${(it.unitPrice.amount * it.qty).toFixed(0)}`))),
            h('hr'),
            h('div.row', h('b', t('total')), h('b', `¥${r.total.amount.toFixed(0)}`)),
          ),
          h('p.fine', L(r.message)),
          h('div.receipt-pay', h('span', t('coins') + ' -¥' + paid.toFixed(0)), h('b', t('balance') + ' ¥' + coins().toFixed(0))),
          h('p.fine', message),
          h('div.row', h('button.btn.primary', { type: 'button', onclick: close }, t('close'))),
        ],
        close,
        'shop',
      );
    }
    const list = h(
      'div.menu-list',
      dishes.map((p) => {
        const n = qty.get(p.id) ?? 0;
        const pr = priceLabel(p, o.rates);
        const count = h('span', String(n));
        const set = (v: number) => {
          qty.set(p.id, Math.max(0, Math.min(20, v)));
          handle.rerender();
        };
        return h(
          'div.menu-item',
          h('div.product-img', productArt(p)),
          h('div', h('div.nm', L(p.name)), h('div.ds', L(p.desc)), h('div.product-price', pr.main, pr.fx ? h('span.fx', pr.fx) : null)),
          h('div.qty', h('button', { type: 'button', 'aria-label': '-', onclick: () => set(n - 1) }, '−'), count, h('button', { type: 'button', 'aria-label': '+', onclick: () => set(n + 1) }, '+')),
        );
      }),
    );
    const sum = total();
    return ui.panel(
      { zh: o.goods ? '天环 · 非遗专柜' : `${o.shop.name.zh} · 菜单`, en: o.goods ? 'Parc Central · Heritage Crafts' : `${o.shop.name.en} · Menu` },
      [
        h(
          'div.shop-meta',
          h('img', { src: `/districts/${o.station.key}.webp`, alt: L(o.station.name), style: { width: '100%', maxHeight: '120px', objectFit: 'cover', borderRadius: '8px', marginBottom: '8px' } }),
          h('p.fine', L(o.station.story.body).split(/\n+/)[0] ?? ''),
        ),
        h('div.disclosure', h('span.chip', t('sponsored')), i18n.lang === 'zh' ? '演示菜单：用游戏币结算，不涉及真实支付。' : 'Demo menu: paid with game coins, no real money involved.'),
        h('div.section-label', t(o.goods ? 'products' : 'menu')),
        list,
        h(
          'div.order-bar',
          h('div', h('div.fine', t('total') + ' · ' + t('balance') + ' ¥' + coins().toFixed(0)), h('div.order-total', '¥' + sum.toFixed(0))),
          h(
            'button.btn.primary' + (sum > 0 && sum <= coins() && !busy ? '' : '.disabled'),
            {
              type: 'button',
              onclick: async () => {
                if (!sum || busy) return;
                if (sum > coins()) {
                  ui.toast(t('insufficientCoins'), 'warn');
                  return;
                }
                busy = true;
                handle.rerender();
                try {
                  const items = dishes.filter((p) => (qty.get(p.id) ?? 0) > 0).map((p) => ({ productId: p.id, qty: qty.get(p.id)! }));
                  const order = await o.api.order(o.shop.id, items, undefined, dishes as Product[]);
                  if (!spend(sum)) {
                    ui.toast(t('insufficientCoins'), 'warn');
                    return;
                  }
                  paid = sum;
                  receipt = order;
                  message = o.goods ? (i18n.lang === 'zh' ? '已用游戏币购得非遗手信。' : 'Souvenir purchased with game coins.') : i18n.lang === 'zh' ? '游戏币已扣除，服务员马上上菜。' : 'Coins spent. Your server will bring the dishes over.';
                  o.onOrder?.(order, sum);
                  o.api.track('buy_click', { stationKey: o.station.key, id: 'order_' + o.shop.id });
                  ui.toast(t('orderPlaced'), 'ok');
                } catch {
                  ui.toast(t('error'), 'warn');
                } finally {
                  busy = false;
                  handle.rerender();
                }
              },
            },
            t('placeOrder'),
          ),
        ),
      ],
      close,
      'shop',
    );
  });
  void clear;
  return handle;
}
