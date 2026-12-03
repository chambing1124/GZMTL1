import qrcode from 'qrcode-generator';
import { h, icon } from '../dom';
import { i18n, t } from '../../core/i18n';
import type { UI } from '../UI';
import type { CheckinSpot, Stamp, Station } from '../../api/types';
import type { ApiClient } from '../../api/client';
import { stampImage, fmtDate } from '../stamp';

const W = 1080;
const H = 1920;
const FONT_SANS = `'PingFang SC','Microsoft YaHei','Noto Sans SC',system-ui,sans-serif`;
const FONT_SERIF = `'Songti SC','STSong','Noto Serif SC','SimSun',serif`;
const FONT_NUM = `'Bahnschrift','DIN Alternate','Arial Narrow',Arial,sans-serif`;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const i = new Image();
    i.crossOrigin = 'anonymous';
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, hh: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + hh, r);
  g.arcTo(x + w, y + hh, x, y + hh, r);
  g.arcTo(x, y + hh, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function drawQR(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const cell = size / (n + 2);
  g.fillStyle = '#edeae3';
  g.fillRect(x, y, size, size);
  g.fillStyle = '#2a2826';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect(x + (c + 1) * cell, y + (r + 1) * cell, Math.ceil(cell), Math.ceil(cell));
}

/** Compose the 9:16 share poster: 3D snapshot + seal + bilingual caption + QR. */
export async function composeCard(o: { stamp: Stamp; station: Station; spot: CheckinSpot; snapshot: string | null; url: string }): Promise<HTMLCanvasElement> {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  const photoH = 1220;
  // background paper
  g.fillStyle = '#edeae3';
  g.fillRect(0, 0, W, H);
  // photo
  g.fillStyle = '#25282b';
  g.fillRect(0, 0, W, photoH);
  if (o.snapshot) {
    try {
      const img = await loadImage(o.snapshot);
      const s = Math.max(W / img.width, photoH / img.height);
      const iw = img.width * s, ih = img.height * s;
      g.drawImage(img, (W - iw) / 2, (photoH - ih) / 2, iw, ih);
    } catch {
      /* keep dark fill */
    }
  } else {
    // stylised fallback: station sign panel
    g.fillStyle = '#2c2f32';
    g.fillRect(90, 420, W - 180, 300);
    g.fillStyle = '#d6be56';
    g.fillRect(90, 712, W - 180, 8);
    roundRect(g, 130, 470, 150, 150, 26);
    g.fill();
    g.fillStyle = '#1e1e1e';
    g.font = `700 110px ${FONT_NUM}`;
    g.textAlign = 'center';
    g.fillText('1', 205, 585);
    g.textAlign = 'left';
    g.fillStyle = '#ecebe6';
    g.font = `600 110px ${FONT_SANS}`;
    g.fillText(o.station.name.zh, 320, 585);
    g.fillStyle = '#a6a9a8';
    g.font = `400 44px ${FONT_SANS}`;
    g.fillText(o.station.name.en, 324, 660);
  }
  const grad = g.createLinearGradient(0, 0, 0, photoH);
  grad.addColorStop(0, 'rgba(15,16,18,0.55)');
  grad.addColorStop(0.18, 'rgba(15,16,18,0)');
  grad.addColorStop(0.75, 'rgba(15,16,18,0)');
  grad.addColorStop(1, 'rgba(15,16,18,0.35)');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, photoH);
  // header
  g.fillStyle = '#f3d03e';
  roundRect(g, 64, 64, 76, 76, 16);
  g.fill();
  g.fillStyle = '#1e1e1e';
  g.font = `700 56px ${FONT_NUM}`;
  g.textAlign = 'center';
  g.fillText('1', 102, 122);
  g.textAlign = 'left';
  g.fillStyle = '#ffffff';
  g.font = `600 40px ${FONT_SANS}`;
  g.fillText('广州地铁1号线 · 城市记忆', 164, 104);
  g.fillStyle = 'rgba(255,255,255,0.75)';
  g.font = `400 26px ${FONT_SANS}`;
  g.fillText('GUANGZHOU METRO LINE 1 · CITY MEMORIES', 166, 140);
  // seal
  const date = fmtDate(o.stamp.createdAt);
  try {
    const seal = await stampImage({ station: o.station, spot: o.spot, date, serial: o.stamp.serial, size: 520, rotate: -8 });
    g.save();
    g.globalAlpha = 0.93;
    g.globalCompositeOperation = 'multiply';
    g.drawImage(seal, W - 520 - 40, photoH - 330, 520, 520);
    g.restore();
  } catch {
    /* seal optional */
  }
  // caption
  const x = 72;
  let y = photoH + 120;
  g.fillStyle = '#b5473a';
  g.font = `600 30px ${FONT_NUM}`;
  g.fillText(`${o.stamp.serial}`, x, y - 30);
  g.fillStyle = '#2a2826';
  g.font = `700 104px ${FONT_SERIF}`;
  g.fillText(o.station.name.zh, x, y + 80);
  g.fillStyle = '#6f6a62';
  g.font = `400 40px ${FONT_SANS}`;
  g.fillText(o.station.name.en, x + 4, y + 140);
  y += 230;
  g.fillStyle = '#2a2826';
  g.font = `600 40px ${FONT_SANS}`;
  g.fillText(o.spot.name.zh, x, y);
  g.fillStyle = '#6f6a62';
  g.font = `400 30px ${FONT_SANS}`;
  g.fillText(o.spot.name.en, x, y + 48);
  g.font = `400 28px ${FONT_NUM}`;
  g.fillText(`${date}  ·  ${i18n.lang === 'zh' ? '线上打卡' : 'Online check-in'}`, x, y + 100);
  // QR
  const qs = 230;
  drawQR(g, o.url, W - qs - 72, H - qs - 120, qs);
  g.fillStyle = '#6f6a62';
  g.font = `400 24px ${FONT_SANS}`;
  g.textAlign = 'center';
  g.fillText('扫码一起漫游 · Scan to explore', W - qs / 2 - 72, H - 76);
  g.textAlign = 'left';
  g.fillStyle = 'rgba(42,40,38,0.45)';
  g.font = `400 20px ${FONT_SANS}`;
  g.fillText('地图数据 © OpenStreetMap contributors', x, H - 76);
  return cv;
}

/** Share panel: preview, upload to backend (for the share page og:image), save/share/copy. */
export function openShare(ui: UI, o: { api: ApiClient; stamp: Stamp; station: Station; spot: CheckinSpot; snapshot: string | null; created: boolean }) {
  const url = o.stamp.shareUrl || `${location.origin}/?station=${encodeURIComponent(o.station.key)}&from=share`;
  let blob: Blob | null = null;
  const preview = h('div.share-preview');
  const useServerCard = !o.snapshot && !!o.stamp.cardUrl;
  if (useServerCard) {
    preview.appendChild(h('img', { src: o.stamp.cardUrl!, alt: '' }));
  }
  const compose = () =>
    composeCard({ stamp: o.stamp, station: o.station, spot: o.spot, snapshot: o.snapshot, url }).then(async (cv) => {
      // an <img> (not the canvas) so in-app browsers such as WeChat can long-press save it
      preview.replaceChildren(h('img', { src: cv.toDataURL('image/jpeg', 0.88), alt: '' }));
      blob = await new Promise<Blob | null>((r) => cv.toBlob(r, 'image/jpeg', 0.88));
      if (blob && o.snapshot && (o.created || !o.stamp.cardUrl)) {
        o.api.uploadCard(o.stamp.id, blob).catch(() => {});
      }
    });
  const ready: Promise<unknown> = useServerCard
    ? fetch(o.stamp.cardUrl!)
        .then((r) => (r.ok && (r.headers.get('content-type') || '').startsWith('image/') ? r.blob() : Promise.reject(r.status)))
        .then((b) => (blob = b))
        .catch(() => compose().catch(() => null))
    : compose().catch(() => null);

  const fileName = `GZL1-${o.stamp.serial}.jpg`;
  const download = async () => {
    await ready;
    if (/MicroMessenger/i.test(navigator.userAgent)) {
      ui.toast(t('longPressSave'), 'info', 4000); // WeChat ignores <a download>
      return;
    }
    if (!blob) {
      ui.toast(t('error'), 'warn');
      return;
    }
    const a = h('a', { href: URL.createObjectURL(blob), download: fileName }) as HTMLAnchorElement;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
    o.api.track('share', { stationKey: o.station.key, id: 'download' });
  };
  const nativeShare = async () => {
    await ready;
    const text = i18n.lang === 'zh' ? `我在广州地铁1号线·${o.station.name.zh}打卡了！` : `I checked in at ${o.station.name.en} on Guangzhou Metro Line 1!`;
    try {
      const file = blob ? new File([blob], fileName, { type: blob.type || 'image/jpeg' }) : null;
      if (file && (navigator as any).canShare?.({ files: [file] })) await navigator.share({ files: [file], text, url });
      else if (navigator.share) await navigator.share({ text, url, title: t('appTitle') });
      else await copy();
      o.api.track('share', { stationKey: o.station.key, id: 'native' });
    } catch {
      /* user cancelled */
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      ui.toast(t('copied'), 'ok');
    } catch {
      ui.toast(url, 'info', 6000);
    }
    o.api.track('share', { stationKey: o.station.key, id: 'copy' });
  };
  const social = (net: 'weibo' | 'x' | 'facebook') => {
    const text = i18n.lang === 'zh' ? `我在广州地铁1号线·${o.station.name.zh}打卡了！#广州地铁1号线#` : `Checked in at ${o.station.name.en}, Guangzhou Metro Line 1`;
    const u = encodeURIComponent(url);
    const tx = encodeURIComponent(text);
    const href =
      net === 'weibo'
        ? `https://service.weibo.com/share/share.php?url=${u}&title=${tx}`
        : net === 'x'
          ? `https://twitter.com/intent/tweet?url=${u}&text=${tx}`
          : `https://www.facebook.com/sharer/sharer.php?u=${u}`;
    window.open(href, '_blank', 'noopener,noreferrer');
    o.api.track('share', { stationKey: o.station.key, id: net });
  };

  return ui.modal((close) => {
    const [a, b] = i18n.both(o.station.name);
    return ui.panel(
      { zh: '打卡纪念卡', en: 'Check-in card' },
      h(
        'div.share-wrap',
        preview,
        h(
          'div.share-side',
          h('h3', `${a} · ${i18n.L(o.spot.name)}`),
          h('div.fine', b),
          h('div.serial', `${t('serial')} ${o.stamp.serial} · ${fmtDate(o.stamp.createdAt)}`),
          o.stamp.local ? h('p.fine', t('offline')) : null,
          h(
            'div.share-actions',
            h('button.btn.primary', { type: 'button', onclick: nativeShare }, icon('share'), t('share')),
            h('button.btn', { type: 'button', onclick: download }, icon('download'), t('download')),
            h('div.share-link', h('input', { value: url, readOnly: true, 'aria-label': 'URL', onfocus: (e: Event) => (e.target as HTMLInputElement).select() }), h('button.btn.ghost', { type: 'button', onclick: copy }, icon('link'), t('copyLink'))),
            h(
              'div.row',
              h('button.btn.ghost', { type: 'button', onclick: () => social('weibo') }, i18n.lang === 'zh' ? '微博' : 'Weibo'),
              h('button.btn.ghost', { type: 'button', onclick: () => social('x') }, 'X'),
              h('button.btn.ghost', { type: 'button', onclick: () => social('facebook') }, 'Facebook'),
            ),
            h('p.fine', i18n.lang === 'zh' ? '微信 / 小红书：保存图片后发布，好友扫码即可进入同一站点。' : 'WeChat / Xiaohongshu / Instagram: save the image and post it; friends can scan the QR code to start at this station.'),
          ),
        ),
      ),
      close,
      'share',
    );
  });
}
