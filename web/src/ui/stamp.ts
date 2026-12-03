import type { CheckinSpot, Station } from '../api/types';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Per-station emblem drawn inside the seal (simple line art, one per explorable station). */
const EMBLEMS: Record<string, string> = {
  // ground-level train on rails with a flower (Fangcun flower town)
  XL: '<path d="M-38 10h76M-34 16h68" /><rect x="-30" y="-14" width="60" height="22" rx="5"/><path d="M-24 -8h12v8h-12zM-6 -8h12v8H-6zM12 -8h12v8H12z"/><circle cx="0" cy="-30" r="5"/><path d="M0 -25v9M-6 -33a6 6 0 010-8M6 -33a6 6 0 000-8"/>',
  // ridge of the Chen Clan Academy hall with a curled ridge end
  CJC: '<path d="M-40 4h80M-34 4v18M34 4v18M-20 4v18M20 4v18M-6 4v18M6 4v18"/><path d="M-44 4l12-14h64l12 14"/><path d="M-32 -10c0-10 8-16 14-12M32 -10c0-10-8-16-14-12"/><path d="M-18 -16h36"/><path d="M-40 26h80"/>',
  // city gate arch with crenellations
  XMK: '<path d="M-36 26V-6h72v32"/><path d="M-36 -6v-8h8v6h8v-6h8v6h8v-6h8v6h8v-6h8v6h8v-6h8v8"/><path d="M-14 26V8a14 14 0 0128 0v18"/><path d="M-42 26h84"/>',
  // memorial obelisk with kapok blossom
  LSLY: '<path d="M-6 26V-26l6-10 6 10v52"/><path d="M-30 26h60M-22 26v-6h44v6"/><circle cx="24" cy="-18" r="4"/><path d="M24 -22v-6M28 -18h6M24 -14v6M20 -18h-6"/>',
  // Dongshan red-brick villa with arched windows and balcony
  DSK: '<path d="M-32 26V-10h64v36"/><path d="M-38 -10L0 -30 38 -10"/><path d="M-20 4v-6a5 5 0 0110 0v6zM10 4v-6a5 5 0 0110 0v6z"/><path d="M-26 10h52M-26 10v4M26 10v4M-14 10v4M0 10v4M14 10v4"/><path d="M-6 26v-8h12v8"/>',
  // CBD towers and the stadium arc
  TYXL: '<path d="M-30 26V-14h12v40M-14 26V-30h14v56M4 26V-20h12v46"/><path d="M-42 26h84"/><path d="M18 26c4-14 12-18 24-18"/><path d="M-10 -24h6M-10 -16h6M-10 -8h6"/>',
};

export interface StampOptions {
  station: Station;
  spot: CheckinSpot;
  date?: string; // YYYY.MM.DD
  serial?: string;
  size?: number;
  rotate?: number;
  empty?: boolean;
}

/** Collectible round seal as an SVG string (used in the passport and drawn onto share cards). */
export function stampSVG(o: StampOptions): string {
  const S = o.size ?? 240;
  const col = o.empty ? '#8a857c' : o.spot.stamp?.colour || '#b5473a';
  const zh = esc(o.station.name.zh);
  const en = esc(o.station.name.en.toUpperCase());
  const date = esc(o.date ?? '');
  const serial = esc(o.serial ?? '');
  const emblem = EMBLEMS[o.station.key] ?? '<circle r="20"/>';
  const rot = o.rotate ?? -6;
  const fontZh = `'Songti SC','STSong','Noto Serif SC','SimSun',serif`;
  const fontEn = `'Bahnschrift','Arial Narrow',Arial,sans-serif`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-120 -120 240 240" width="${S}" height="${S}">
  <defs>
    <path id="arcTop" d="M-86 0a86 86 0 0 1 172 0"/>
    <path id="arcBot" d="M-92 0a92 92 0 0 0 184 0"/>
    <filter id="ink" x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${(o.station.key.charCodeAt(0) * 7) % 97}" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.6 1.25" result="m"/>
      <feComposite in="SourceGraphic" in2="m" operator="in"/>
    </filter>
  </defs>
  <g transform="rotate(${rot})" filter="url(#ink)" fill="none" stroke="${col}" color="${col}">
    <circle r="112" stroke-width="5"/>
    <circle r="102" stroke-width="1.6"/>
    <circle r="66" stroke-width="1.6"/>
    <text font-family="${fontZh}" font-size="19" font-weight="700" fill="${col}" stroke="none" letter-spacing="3"><textPath href="#arcTop" startOffset="50%" text-anchor="middle">广州地铁 1 号线 · 城市记忆</textPath></text>
    <text font-family="${fontEn}" font-size="13" fill="${col}" stroke="none" letter-spacing="2.4"><textPath href="#arcBot" startOffset="50%" text-anchor="middle">${en} · GUANGZHOU METRO LINE 1</textPath></text>
    <g stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" transform="translate(0,-6) scale(0.82)">${emblem}</g>
    <text y="46" font-family="${fontZh}" font-size="26" font-weight="700" fill="${col}" stroke="none" text-anchor="middle" letter-spacing="4">${zh}</text>
    ${date ? `<text y="-48" font-family="${fontEn}" font-size="12" fill="${col}" stroke="none" text-anchor="middle" letter-spacing="1.5">${date}</text>` : ''}
    ${serial ? `<text y="84" font-family="${fontEn}" font-size="11" fill="${col}" stroke="none" text-anchor="middle" letter-spacing="1.2">${serial}</text>` : ''}
    <path d="M-104 -6h8M96 -6h8" stroke-width="2"/>
  </g>
</svg>`;
}

export function stampElement(o: StampOptions): HTMLElement {
  const el = document.createElement('div');
  el.className = 'stamp';
  // stampSVG escapes all interpolated text; content comes from our own data files
  el.innerHTML = stampSVG(o);
  return el;
}

/** Rasterise the stamp to an <img> for drawing on canvas. */
export function stampImage(o: StampOptions): Promise<HTMLImageElement> {
  const blob = new Blob([stampSVG(o)], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve(img);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    img.onerror = reject;
    img.src = url;
  });
}

export function fmtDate(iso: string): string {
  const d = iso ? new Date(iso) : new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
}
