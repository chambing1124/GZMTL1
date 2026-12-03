import { h, lineBadge } from '../dom';
import { i18n, t, L } from '../../core/i18n';
import type { UI } from '../UI';
import type { LineInfo, LineStation } from '../../api/types';
import { lineStrip } from './lineStrip';

const LEVEL: Record<string, { zh: string; en: string }> = {
  underground: { zh: '地下站', en: 'Underground' },
  ground: { zh: '地面站', en: 'At grade' },
  elevated: { zh: '高架站', en: 'Elevated' },
};

/**
 * Line map: choose a destination (choose mode) or browse (view mode).
 * onChoose(dest) is called with the station key; the navigator decides ride vs. direct jump.
 */
export function openLineMap(
  ui: UI,
  o: { line: LineInfo; current: string; choose: boolean; onChoose: (key: string) => void; onJump?: (key: string) => void },
) {
  const explorable = o.line.stations.filter((s) => s.explorable);
  let selected = (explorable.find((s) => s.key !== o.current) ?? explorable[0])?.key;
  const handle = ui.modal((close) => {
    const st = o.line.stations.find((s) => s.key === selected) as LineStation | undefined;
    const cur = o.line.stations.find((s) => s.key === o.current);
    const strip = lineStrip(o.line, {
      current: o.current,
      selected,
      onSelect: (k) => {
        selected = k;
        handle.rerender();
      },
    });
    const detail = st
      ? h(
          'div.lm-detail',
          h(
            'div',
            h('div.row', lineBadge('1', 'md'), h('div', h('h3', i18n.lang === 'zh' ? st.name.zh : st.name.en), h('div.en', i18n.lang === 'zh' ? st.name.en : st.name.zh))),
            h('p', descFor(st.key)),
          ),
          h(
            'div.lm-facts',
            h('div.lm-fact', h('b', i18n.lang === 'zh' ? '车站形式' : 'Station'), L(LEVEL[st.level])),
            st.transfers.length
              ? h('div.lm-fact', h('b', t('transferTo')), h('span.row', st.transfers.map((n) => h('span.chip', n === 'GF' ? (i18n.lang === 'zh' ? '广佛线' : 'Guangfo') : (i18n.lang === 'zh' ? `${n}号线` : `Line ${n}`)))))
              : null,
            cur ? h('div.lm-fact', h('b', i18n.lang === 'zh' ? '当前位置' : 'You are at'), L(cur.name)) : null,
            h(
              'div.lm-actions',
              st.key !== o.current
                ? h('button.btn.primary', { type: 'button', onclick: () => { close(); o.onChoose(st.key); } }, i18n.lang === 'zh' ? `乘车前往 ${st.name.zh}` : `Ride to ${st.name.en}`)
                : h('button.btn.primary', { type: 'button', onclick: () => { close(); o.onChoose(st.key); } }, i18n.lang === 'zh' ? '进入站台' : 'Go to the platform'),
              !o.choose || st.key !== o.current
                ? h('button.btn.ghost', { type: 'button', onclick: () => { close(); (o.onJump ?? ui.handlers.jump)(st.key); } }, i18n.lang === 'zh' ? '直接到站' : 'Jump there')
                : null,
            ),
          ),
        )
      : null;
    return ui.panel(o.choose ? t('destination') : { zh: '广州地铁1号线 线路图', en: 'Guangzhou Metro Line 1' }, [
      h('div.fine', i18n.lang === 'zh' ? '黄色大圆点为可出站探索的车站，点击选择。' : 'Large yellow dots are explorable stations. Click one to select it.'),
      strip,
      detail as HTMLElement,
    ].filter(Boolean) as HTMLElement[], close, 'linemap');
  });
  return handle;
}

/** Short pitch per explorable station (full stories live in station content). */
function descFor(key: string): string {
  const D: Record<string, { zh: string; en: string }> = {
    XL: { zh: '1号线西端起点，地面车站。列车从这里驶上地面段，沿途是芳村的花地与旧厂房。', en: 'Western terminus at ground level, where trains run on the open-air stretch through Fangcun.' },
    CJC: { zh: '西关的门户。出站即是陈氏书院，岭南工艺的“博物馆”。', en: "Gateway to Xiguan. Step out to the Chen Clan Academy, a showcase of Lingnan crafts." },
    XMK: { zh: '广州古城的西门所在，瓮城遗址与骑楼老街就在脚下。', en: "Site of the old city's west gate, with the barbican ruins and arcade streets." },
    LSLY: { zh: '中山三路上的广州起义烈士陵园，木棉与松柏间的城市记忆。', en: "Martyrs' Park on Zhongshan 3rd Road: kapok trees, cypresses and the city's revolutionary memory." },
    DSK: { zh: '东山洋楼与新河浦的红砖小巷，老洋房里开满了小店。', en: 'Red-brick villas and lanes of Dongshan, old mansions now full of small shops.' },
    TYXL: { zh: '天河 CBD 的心脏，1号线与3号线的换乘大站，三十年从农田到城市中心。', en: 'Heart of Tianhe CBD and the Line 1/3 interchange: thirty years from farmland to city centre.' },
  };
  return L(D[key]) || '';
}
