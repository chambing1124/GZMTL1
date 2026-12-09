import { h, icon } from '../dom';
import { i18n, t, L, type L10n } from '../../core/i18n';
import type { UI } from '../UI';
import type { Product, Shop, Station } from '../../api/types';
import type { ApiClient } from '../../api/client';

export interface ShopCtx {
  api: ApiClient;
  station: Station;
  shop: Shop;
  disclosure: L10n;
  rates: Record<string, number>;
}

export function priceLabel(p: Product, rates: Record<string, number>): { main: string; fx: string } {
  const { amount, currency } = p.price;
  const sym: Record<string, string> = { CNY: '¥', USD: 'US$', EUR: '€', HKD: 'HK$' };
  const main = `${sym[currency] ?? currency + ' '}${amount.toFixed(amount % 1 ? 2 : 0)}`;
  let fx = '';
  if (i18n.lang === 'en' && currency === 'CNY' && rates.USD) fx = `≈ US$${(amount * rates.USD).toFixed(0)}`;
  return { main, fx };
}

/** Placeholder product art (vector) until real photos are supplied. Chosen by tag. */
export function productArt(p: Product): SVGElement | HTMLElement {
  if (p.images?.[0]) {
    const img = h('img', { src: p.images[0], alt: L(p.name), loading: 'lazy' }) as HTMLImageElement;
    img.onerror = () => img.replaceWith(productArt({ ...p, images: [] }));
    return img;
  }
  const tag = (p.tags?.[0] || '').toLowerCase();
  const ink = '#5b544b';
  const accent = tag === 'tea' ? '#7f8f6a' : tag === 'porcelain' || tag === 'guangcai' ? '#6f8aa6' : tag === 'fan' ? '#b5473a' : '#b08f5a';
  const shapes: Record<string, string> = {
    tea: `<rect x="70" y="40" width="60" height="78" rx="6" fill="${accent}"/><rect x="66" y="32" width="68" height="14" rx="4" fill="${ink}"/><rect x="80" y="62" width="40" height="30" fill="#edeae3" opacity=".85"/>`,
    porcelain: `<path d="M62 52h76l-8 52a14 14 0 01-14 12H84a14 14 0 01-14-12z" fill="#f4f2ec" stroke="${ink}" stroke-width="2"/><path d="M74 70c12 10 40 10 52 0" stroke="${accent}" stroke-width="4" fill="none"/><circle cx="100" cy="88" r="7" fill="${accent}"/>`,
    fan: `<path d="M100 118L40 56a84 84 0 01120 0z" fill="${accent}" opacity=".9"/><path d="M100 118L40 56M100 118L60 42M100 118L80 36M100 118L100 34M100 118L120 36M100 118L140 42M100 118L160 56" stroke="#edeae3" stroke-width="2"/>`,
    postcard: `<rect x="46" y="44" width="108" height="72" rx="3" fill="#f4f2ec" stroke="${ink}" stroke-width="2"/><rect x="54" y="52" width="52" height="56" fill="${accent}" opacity=".7"/><path d="M116 60h28M116 72h28M116 84h20" stroke="${ink}" stroke-width="2"/>`,
    bag: `<path d="M60 56h80l-6 62H66z" fill="${accent}"/><path d="M80 56v-8a20 20 0 0140 0v8" stroke="${ink}" stroke-width="4" fill="none"/>`,
    food: `<rect x="54" y="58" width="92" height="56" rx="10" fill="${accent}"/><rect x="54" y="50" width="92" height="16" rx="6" fill="${ink}"/><circle cx="100" cy="88" r="14" fill="#edeae3" opacity=".9"/>`,
    book: `<rect x="62" y="36" width="76" height="86" rx="3" fill="${accent}"/><rect x="70" y="44" width="60" height="70" fill="#f4f2ec" opacity=".2"/><path d="M76 62h48M76 74h36" stroke="#edeae3" stroke-width="3"/>`,
  };
  const key = shapes[tag] ? tag : tag === 'guangcai' ? 'porcelain' : tag === 'snack' || tag === 'sauce' ? 'food' : tag === 'print' || tag === 'map' ? 'postcard' : tag === 'tote' ? 'bag' : 'book';
  const wrap = document.createElement('div');
  wrap.style.width = '100%';
  wrap.style.height = '100%';
  // static shapes, no user input interpolated
  wrap.innerHTML = `<svg viewBox="0 0 200 150" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice"><rect width="200" height="150" fill="#e3dfd5"/><ellipse cx="100" cy="124" rx="58" ry="6" fill="#000" opacity=".08"/>${shapes[key]}</svg>`;
  return wrap;
}

async function buy(ctx: ShopCtx, p: Product, ch: 'cn' | 'global', src: 'scene' | 'modal', ui: UI) {
  ctx.api.track('buy_click', { stationKey: ctx.station.key, id: `${p.id}_${ch}` });
  if (ctx.api.online) {
    window.open(ctx.api.buyUrl(p.id, ch, src), '_blank', 'noopener');
    return;
  }
  const link = await ctx.api.localLink(p.id, ch);
  if (link && /^https?:\/\//i.test(link)) window.open(link, '_blank', 'noopener,noreferrer');
  else ui.toast(t('linkSoon'), 'info');
}

function buyButtons(ui: UI, ctx: ShopCtx, p: Product, src: 'scene' | 'modal') {
  const mk = (ch: 'cn' | 'global') => {
    const ok = p.buy[ch];
    return h(
      `button.btn${ch === 'global' ? '.primary' : ''}${ok ? '' : '.disabled'}`,
      { type: 'button', onclick: () => buy(ctx, p, ch, src, ui) },
      icon('bag'),
      h('span', ch === 'cn' ? t('buyCn') : t('buyGlobal')),
      ok ? null : h('span.sub', `· ${t('linkSoon')}`),
    );
  };
  return h('div.pd-buy', mk('global'), mk('cn'));
}

/** Product detail (opened when the player inspects an item on a shelf, or from the shop list). */
export function openProduct(ui: UI, ctx: ShopCtx, p: Product, src: 'scene' | 'modal' = 'scene') {
  ctx.api.track('product_view', { stationKey: ctx.station.key, id: p.id });
  return ui.modal((close) => {
    const pr = priceLabel(p, ctx.rates);
    const [na, nb] = i18n.both(p.name);
    return ui.panel(
      ctx.shop.name,
      h(
        'div.pd',
        h('div.product-img', productArt(p)),
        h(
          'div',
          h('h3', na),
          h('div.fine', nb),
          h('div.product-price', pr.main, pr.fx ? h('span.fx', pr.fx) : null),
          h('p', L(p.desc)),
          buyButtons(ui, ctx, p, src),
          h('div.disclosure', { style: { marginTop: '14px' } }, h('span.chip', t('sponsored')), L(ctx.disclosure)),
        ),
      ),
      close,
      'shop',
    );
  });
}

/** Shop overview: real address, disclosure, product grid. */
export function openShop(ui: UI, ctx: ShopCtx) {
  return ui.modal((close) => {
    const s = ctx.shop;
    return ui.panel(
      s.name,
      [
        h(
          'div.shop-meta',
          h('img', { src: `/districts/${ctx.station.key}.webp`, alt: L(ctx.station.name), style: { width: '100%', maxHeight: '130px', objectFit: 'cover', borderRadius: '8px', marginBottom: '8px' } }),
          h('div', h('div.chip', L(s.category)), h('div.addr', { style: { marginTop: '8px' } }, `${t('realAddress')}：${L(s.realAddress)}`)),
          h('p.fine', { style: { marginTop: '6px' } }, L(ctx.station.story.body).split(/\n+/)[0] ?? ''),
          h('div.disclosure', h('span.chip', t('sponsored')), L(ctx.disclosure)),
        ),
        h('div.section-label', t('products')),
        h(
          'div.shop-grid',
          s.products.map((p) => {
            const pr = priceLabel(p, ctx.rates);
            return h(
              'button.product',
              { type: 'button', onclick: () => openProduct(ui, ctx, p, 'modal') },
              h('div.product-img', productArt(p)),
              h('div.product-info', h('div.product-name', L(p.name)), h('div.product-price', pr.main, pr.fx ? h('span.fx', pr.fx) : null)),
            );
          }),
        ),
      ],
      close,
      'shop',
    );
  });
}
