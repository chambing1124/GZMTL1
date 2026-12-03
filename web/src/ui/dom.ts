type Child = Node | string | number | null | undefined | false | Child[];
type Attrs = Record<string, any> & { class?: string; style?: string | Partial<CSSStyleDeclaration> };

/** Minimal hyperscript: h('div.card#id', {onclick}, children). Text is always set via textContent (no innerHTML). */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K | string, attrs?: Attrs | Child, ...children: Child[]): HTMLElement {
  const m = /^([a-z0-9-]+)?((?:[.#][\w-]+)*)$/i.exec(tag as string);
  const el = document.createElement((m?.[1] || 'div') as K);
  if (m?.[2]) {
    for (const part of m[2].match(/[.#][\w-]+/g) || []) {
      if (part[0] === '.') el.classList.add(part.slice(1));
      else el.id = part.slice(1);
    }
  }
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) {
    children.unshift(attrs as Child);
    attrs = undefined;
  }
  if (attrs) {
    for (const [k, v] of Object.entries(attrs as Attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className += (el.className ? ' ' : '') + v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k in el && typeof v !== 'string') (el as any)[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, children);
  return el;
}

function append(el: Node, children: Child[]) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

/** SVG element helper (namespaced). */
export function svg(tag: string, attrs: Record<string, string | number> = {}, ...children: (SVGElement | string)[]): SVGElement {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const c of children) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  return el;
}

export function clear(el: Element) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

/** Line 1 roundel badge: yellow rounded square with "1" (or another line number). */
export function lineBadge(n = '1', size: 'sm' | 'md' | 'lg' = 'md') {
  return h(`span.line-badge.${size}`, { 'data-line': n }, n);
}

/** Exit letter badge as on GZ Metro exit signage. */
export function exitBadge(ref: string, dim = false) {
  return h(`span.exit-badge${dim ? '.dim' : ''}`, ref);
}

export function icon(name: 'map' | 'passport' | 'globe' | 'gear' | 'help' | 'close' | 'share' | 'download' | 'link' | 'bag' | 'info' | 'stamp' | 'exit' | 'train' | 'back' | 'arrow') {
  const paths: Record<string, string> = {
    map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
    passport: 'M6 3h11a1 1 0 011 1v16a1 1 0 01-1 1H6a1 1 0 01-1-1V4a1 1 0 011-1zM11.5 8.5a3 3 0 100 6 3 3 0 000-6zM8 17.5h7',
    globe: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9s1.3-6.4 3.8-9z',
    gear: 'M12 8.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7 7 0 01-2 1.2L14.8 21h-4l-.3-2.4a7 7 0 01-2-1.2l-1.9.7-2-3.4 1.6-1.2a7 7 0 010-2.4L4.6 9.9l2-3.4 1.9.7a7 7 0 012-1.2l.3-2h4l.3 2a7 7 0 012 1.2l1.9-.7 2 3.4-1.6 1.2a7 7 0 010 2.4z',
    help: 'M12 3a9 9 0 100 18 9 9 0 000-18zM9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.1-1.5 2.2M12 17h.01',
    close: 'M6 6l12 12M18 6L6 18',
    share: 'M16 6l-4-3-4 3M12 3v12M6 11H5a1 1 0 00-1 1v8a1 1 0 001 1h14a1 1 0 001-1v-8a1 1 0 00-1-1h-1',
    download: 'M12 3v12M7 10l5 5 5-5M5 20h14',
    link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
    bag: 'M6 8h12l-1 12H7zM9 8V6a3 3 0 016 0v2',
    info: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v6M12 7.5h.01',
    stamp: 'M9 3h6v5l-1 3h4a2 2 0 012 2v2H4v-2a2 2 0 012-2h4L9 8zM5 19h14',
    exit: 'M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10',
    train: 'M7 3h10a3 3 0 013 3v9a3 3 0 01-3 3H7a3 3 0 01-3-3V6a3 3 0 013-3zM4 11h16M8 18l-2 3M16 18l2 3M8 14.5h.01M16 14.5h.01',
    back: 'M15 5l-7 7 7 7',
    arrow: 'M5 12h14M13 6l6 6-6 6',
  };
  const s = svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' });
  s.appendChild(svg('path', { d: paths[name], fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  return s;
}
