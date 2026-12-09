import { h } from '../dom';
import { i18n, t } from '../../core/i18n';
import type { UI } from '../UI';
import type { Store } from '../../app/store';
import type { Quality } from '../../core/Engine';

export function openSettings(ui: UI, store: Store) {
  const handle = ui.modal((close) => {
    const s = store.settings;
    const seg = <T extends string>(value: T, options: Array<[T, string]>, set: (v: T) => void) =>
      h(
        'div.seg',
        options.map(([v, label]) =>
          h(`button${v === value ? '.on' : ''}`, { type: 'button', onclick: () => { set(v); setTimeout(() => handle.rerender(), 0); } }, label),
        ),
      );
    const panel = ui.panel(
      t('settings'),
      [
        h('div.set-row', h('span', t('language')), seg(i18n.lang, [['zh', '中文'], ['en', 'English']], (v) => store.update({ lang: v }))),
        h(
          'div.set-row',
          h('span', t('quality')),
          seg<Quality>(s.quality, [['low', t('qLow')], ['medium', t('qMedium')], ['high', t('qHigh')]], (v) => store.update({ quality: v })),
        ),
        h('div.set-row', h('span', t('cityLight')), seg(s.cityLook, [['auto',t('lightAuto')],['day',t('day')],['dusk',t('dusk')]], v=>store.update({cityLook:v}))),
        h(
          'div.set-row',
          h('span', t('sensitivity')),
          h('input', { type: 'range', min: '0.6', max: '5', step: '0.1', value: String(s.sensitivity), oninput: (e: Event) => store.update({ sensitivity: Number((e.target as HTMLInputElement).value) }) }),
        ),
        h('div.set-row', h('span', t('invertY')), h('input', { type: 'checkbox', checked: s.invertY, onchange: (e: Event) => store.update({ invertY: (e.target as HTMLInputElement).checked }) })),
        h('div.set-row', h('span', t('headBob')), h('input', { type: 'checkbox', checked: s.headBob, onchange: (e: Event) => store.update({ headBob: (e.target as HTMLInputElement).checked }) })),
        h('div.set-row', h('button.btn', { type: 'button', onclick: () => { close(); ui.handlers.passport(); } }, t('passport')), h('button.btn', { type: 'button', onclick: () => { close(); ui.handlers.help(); } }, t('help'))),
        h('p.fine', t('disclaimer'), h('br'), t('osm')),
      ],
      close,
      'settings',
    );
    return panel;
  });
  return handle;
}

export function openHelp(ui: UI, touch: boolean) {
  return ui.modal((close) =>
    ui.panel(
      t('help'),
      h(
        'div.help-list',
        touch ? h('div', t('ctlTouch')) : [h('div', h('span.k', 'W'), h('span.k', 'A'), h('span.k', 'S'), h('span.k', 'D'), t('ctlMove')), h('div', t('ctlLook')), h('div', h('span.k', 'E'), t('ctlInteract'))],
        h(
          'div',
          i18n.lang === 'zh'
            ? '玩法：在线路图上选择目的站并乘车，列车途经的车站不停车。到站开门后走出车门即可下车，或按 N 直接前往下一站。下车后跟着出口导向牌找到扶梯口，查看出口信息，只有选对通往该街区的真实出口才能出站。回到站台后，看站台上方的到站屏等车，列车进站开门后走进车厢即可上车。街区里有黄色信息点、红色打卡点和店铺，靠近后按 E 互动。'
            : 'How to play: pick a destination on the line map and ride there; the train runs through the stations in between. When the doors open, step off, or press N to ride on to the next station. Follow the exit signs to the escalator and read the exit board: only the real exit for the neighbourhood takes you outside. Back on the platform, the board shows when the next train comes; walk in when its doors open. In the streets, walk up to the yellow info points, red check-in spots and shops and press E.',
        ),
      ),
      close,
      'settings',
    ),
  );
}
