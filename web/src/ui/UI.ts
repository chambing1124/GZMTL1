import { h, clear, icon, lineBadge } from './dom';
import { i18n, t, L, type L10n } from '../core/i18n';
import type { Input } from '../core/Input';
import type { Interactable } from '../core/Interactor';
import type { Store } from '../app/store';
import type { Engine } from '../core/Engine';

export interface ModalOptions {
  className?: string;
  /** Called after the modal closes (any reason). */
  onClose?: () => void;
  /** Closing via backdrop click / Esc allowed (default true). */
  dismissable?: boolean;
  /** Keep gameplay input enabled (for non-blocking overlays). */
  passive?: boolean;
}

export interface ModalHandle {
  close: () => void;
  rerender: () => void;
  el: HTMLElement;
}

/**
 * DOM overlay shell: loading screen, HUD, interaction prompt, toasts, modal stack and fades.
 * Feature panels (line map, exit board, info card, passport, share, shop) live in ui/panels and
 * render into modals through `ui.modal(render)`; render functions are re-run on language change.
 */
export class UI {
  readonly root: HTMLElement;
  private hudEl: HTMLElement;
  private locEl: HTMLElement;
  private promptEl: HTMLElement;
  private actionBtn: HTMLButtonElement;
  private toastsEl: HTMLElement;
  private loadingEl: HTMLElement;
  private fadeEl: HTMLElement;
  private pauseEl: HTMLElement;
  private crosshair: HTMLElement;
  private modals: Array<{ handle: ModalHandle; render: (close: () => void) => HTMLElement; opts: ModalOptions }> = [];
  private location: { primary: L10n | null; secondary?: L10n | string; mode?: string } = { primary: null };
  private focused: Interactable | null = null;
  /** HUD buttons call these; App wires them. */
  handlers = { map: () => {}, passport: () => {}, settings: () => {}, help: () => {}, action: () => {}, jump: (_key: string) => {} };

  constructor(
    host: HTMLElement,
    readonly input: Input,
    readonly store: Store,
    readonly engine: Engine,
  ) {
    this.root = host;
    this.crosshair = h('div.crosshair');
    this.locEl = h('div.hud-loc');
    this.hudEl = h(
      'div.hud.hidden',
      this.locEl,
      h(
        'div.hud-actions',
        this.hudButton('map', 'map', () => this.handlers.map()),
        this.hudButton('passport', 'passport', () => this.handlers.passport()),
        this.hudButton('globe', 'language', () => this.store.update({ lang: i18n.lang === 'zh' ? 'en' : 'zh' })),
        this.hudButton('gear', 'settings', () => this.handlers.settings()),
        this.hudButton('help', 'help', () => this.handlers.help()),
      ),
    );
    this.promptEl = h('div.prompt.hidden');
    this.actionBtn = h('button.touch-action.hidden', { type: 'button', onclick: () => this.handlers.action() }) as HTMLButtonElement;
    this.toastsEl = h('div.toasts');
    this.loadingEl = h('div.loading.hidden');
    this.fadeEl = h('div.fade');
    this.pauseEl = h('div.paused.hidden');
    host.append(this.crosshair, this.hudEl, this.promptEl, this.actionBtn, this.toastsEl, this.pauseEl, this.fadeEl, this.loadingEl);

    i18n.on('change', () => {
      this.renderLocation();
      this.renderPrompt();
      this.hudEl.querySelectorAll<HTMLElement>('[data-tkey]').forEach((b) => {
        b.title = t(b.dataset.tkey as any);
        b.setAttribute('aria-label', b.title);
      });
      for (const m of this.modals) m.handle.rerender();
      this.pauseEl.textContent = t('paused');
    });
    input.on('lockchange', (locked) => this.updatePause(locked));
    input.on('devicechange', () => {
      this.renderPrompt();
      this.updatePause(this.input.locked);
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.modals.length) {
        const top = this.modals[this.modals.length - 1];
        if (top.opts.dismissable !== false) top.handle.close();
      }
    });
  }

  private hudButton(ic: Parameters<typeof icon>[0], tkey: Parameters<typeof t>[0], fn: () => void) {
    const b = h('button.hud-btn', { type: 'button', title: t(tkey), 'aria-label': t(tkey), dataset: { tkey }, onclick: (e: Event) => { e.stopPropagation(); (e.currentTarget as HTMLElement).blur(); fn(); } }, icon(ic));
    return b;
  }

  // ------------------------------------------------------------------ HUD
  showHud(on: boolean, mode: 'walk' | 'ride' | 'menu' = 'walk') {
    this.hudEl.classList.toggle('hidden', !on);
    this.crosshair.classList.toggle('hidden', !on || mode !== 'walk');
    this.root.dataset.mode = mode;
    if (!on) this.prompt(null);
    this.updatePause(this.input.locked);
  }

  /** Current HUD visibility and mode, so a failed scene switch can put it back. */
  hudState(): { on: boolean; mode: 'walk' | 'ride' | 'menu' } {
    return { on: !this.hudEl.classList.contains('hidden'), mode: (this.root.dataset.mode as 'walk' | 'ride' | 'menu') || 'walk' };
  }

  setLocation(primary: L10n | null, secondary?: L10n | string) {
    this.location = { primary, secondary };
    this.renderLocation();
  }

  private renderLocation() {
    clear(this.locEl);
    const { primary, secondary } = this.location;
    if (!primary) return;
    const [a, b] = i18n.both(primary);
    this.locEl.append(
      lineBadge('1', 'sm'),
      h('div.hud-loc-text', h('div.hud-loc-main', a), h('div.hud-loc-sub', typeof secondary === 'string' ? secondary : secondary ? L(secondary) : b)),
    );
  }

  /** Interaction prompt for the focused hotspot (desktop "E" chip, touch action button). */
  prompt(it: Interactable | null) {
    this.focused = it;
    this.renderPrompt();
  }

  private renderPrompt() {
    const it = this.focused;
    const touch = this.input.isTouch;
    this.promptEl.classList.toggle('hidden', !it || touch || this.modals.length > 0);
    this.actionBtn.classList.toggle('hidden', !it || !touch || this.modals.length > 0);
    if (!it) return;
    clear(this.promptEl);
    this.promptEl.dataset.kind = it.kind;
    this.promptEl.append(h('span.key', 'E'), h('span', it.label()));
    this.actionBtn.dataset.kind = it.kind;
    this.actionBtn.textContent = it.label();
  }

  private updatePause(locked: boolean) {
    this.root.classList.toggle('controls-paused', !locked && !this.input.isTouch);
    const walking = !this.hudEl.classList.contains('hidden') && this.root.dataset.mode === 'walk';
    const show = walking && !locked && !this.input.isTouch && this.modals.length === 0;
    this.pauseEl.textContent = t('paused');
    this.pauseEl.classList.toggle('hidden', !show);
  }

  // ------------------------------------------------------------------ toasts
  toast(text: string, kind: 'info' | 'ok' | 'warn' = 'info', ms = 3200) {
    const el = h(`div.toast.${kind}`, text);
    this.toastsEl.appendChild(el);
    requestAnimationFrame(() => el.classList.add('in'));
    setTimeout(() => {
      el.classList.remove('in');
      setTimeout(() => el.remove(), 400);
    }, ms);
  }

  // ------------------------------------------------------------------ modals
  get modalOpen() {
    return this.modals.some((m) => !m.opts.passive);
  }

  modal(render: (close: () => void) => HTMLElement, opts: ModalOptions = {}): ModalHandle {
    const wrap = h(`div.modal${opts.className ? '.' + opts.className.split(' ').join('.') : ''}`);
    const backdrop = h('div.modal-backdrop');
    if (!opts.passive) wrap.appendChild(backdrop);
    let closed = false;
    const entry = {
      handle: {
        el: wrap,
        close: () => {
          if (closed) return;
          closed = true;
          wrap.classList.remove('in');
          setTimeout(() => wrap.remove(), 220);
          this.modals = this.modals.filter((m) => m !== entry);
          if (!this.modalOpen) {
            this.input.setEnabled(true);
          }
          this.renderPrompt();
          this.updatePause(this.input.locked);
          opts.onClose?.();
        },
        rerender: () => {
          const old = wrap.querySelector(':scope > .modal-body');
          const body = h('div.modal-body', render(entry.handle.close));
          if (old) old.replaceWith(body);
          else wrap.appendChild(body);
        },
      } as ModalHandle,
      render,
      opts,
    };
    if (opts.dismissable !== false && !opts.passive) backdrop.addEventListener('click', () => entry.handle.close());
    if (!opts.passive) {
      const act = document.activeElement as HTMLElement | null;
      if (act && act !== document.body && !wrap.contains(act)) act.blur?.();
    }
    this.modals.push(entry);
    entry.handle.rerender();
    this.root.appendChild(wrap);
    requestAnimationFrame(() => wrap.classList.add('in'));
    if (!opts.passive) this.input.setEnabled(false);
    this.renderPrompt();
    this.updatePause(this.input.locked);
    return entry.handle;
  }

  closeAll() {
    for (const m of [...this.modals]) m.handle.close();
  }

  /** Standard panel chrome: title bar with bilingual heading and a close button. */
  panel(title: L10n | string, body: HTMLElement | HTMLElement[], close: () => void, extraClass = ''): HTMLElement {
    const [a, b] = typeof title === 'string' ? [title, ''] : i18n.both(title);
    return h(
      `section.panel${extraClass ? '.' + extraClass : ''}`,
      { role: 'dialog', 'aria-label': a },
      h(
        'header.panel-head',
        h('div.panel-title', h('div.panel-title-main', a), b ? h('div.panel-title-sub', b) : null),
        h('button.icon-btn', { type: 'button', title: t('close'), 'aria-label': t('close'), onclick: close }, icon('close')),
      ),
      h('div.panel-content', body),
    );
  }

  // ------------------------------------------------------------------ loading & fades
  showLoading(title: L10n | null, sub?: L10n) {
    clear(this.loadingEl);
    const [a, b] = title ? i18n.both(title) : [t('loading'), ''];
    this.loadingEl.append(
      h(
        'div.loading-card',
        h('div.loading-sign', lineBadge('1', 'lg'), h('div', h('div.loading-title', a), h('div.loading-sub', sub ? L(sub) : b))),
        h('div.loading-bar', h('div.loading-fill')),
        h('div.loading-label', t('loading')),
      ),
    );
    this.loadingEl.classList.remove('hidden');
    this.loadingEl.classList.add('in');
  }

  loadingProgress(f: number, label?: string) {
    const fill = this.loadingEl.querySelector<HTMLElement>('.loading-fill');
    if (fill) fill.style.transform = `scaleX(${Math.max(0.02, Math.min(1, f))})`;
    const lab = this.loadingEl.querySelector<HTMLElement>('.loading-label');
    if (lab && label) lab.textContent = label;
  }

  hideLoading() {
    this.loadingEl.classList.remove('in');
    setTimeout(() => this.loadingEl.classList.add('hidden'), 450);
  }

  /** Fade the whole view to black (1) or back (0). */
  fade(to: 0 | 1, ms = 500): Promise<void> {
    this.fadeEl.style.transitionDuration = ms + 'ms';
    this.fadeEl.classList.toggle('on', to === 1);
    return new Promise((r) => setTimeout(r, ms));
  }

  /** Screen element for arbitrary overlays owned by a scene (e.g. the ride PIS strip). */
  layer(className: string): HTMLElement {
    const el = h(`div.layer.${className}`);
    this.root.insertBefore(el, this.promptEl);
    return el;
  }
}
