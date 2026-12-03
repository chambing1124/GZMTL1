import { Emitter } from './events';

export interface InputEvents {
  interact: void;
  key: string; // KeyboardEvent.code of a non-movement key press
  lockchange: boolean;
  /** the last-used input switched between touch (true) and mouse/keyboard (false) */
  devicechange: boolean;
}

/**
 * Keyboard + mouse (pointer lock, with drag-to-look fallback) + touch (virtual stick on the
 * left half, drag-to-look on the right half). Scenes read `moveX/moveY` and consume look deltas.
 */
export class Input extends Emitter<InputEvents> {
  readonly keys = new Set<string>();
  /** Accumulated look delta in pixels since the last consumeLook(). */
  private lookX = 0;
  private lookY = 0;
  /** -1..1 strafe (x) and forward (y) from the touch stick. */
  stickX = 0;
  stickY = 0;
  enabled = true;
  /** touch UI (stick, action button) vs mouse UI; follows the last-used input on hybrid laptops */
  isTouch: boolean;
  locked = false;

  private dragId: number | null = null;
  private dragLast = { x: 0, y: 0 };
  private stickId: number | null = null;
  private stickOrigin = { x: 0, y: 0 };
  private stickEl: HTMLDivElement;
  private knobEl: HTMLDivElement;
  private mouseDrag = false;

  constructor(private readonly target: HTMLElement) {
    super();
    // primary pointer only: touchscreen laptops expose ontouchstart even when used with a mouse
    this.isTouch = matchMedia('(pointer: coarse)').matches;

    window.addEventListener('keydown', (e) => {
      if (isTyping(e)) return;
      if (!this.keys.has(e.code)) {
        if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'NumpadEnter') {
          // Enter on a focused button is that button's click, not an interaction
          const onButton = e.code !== 'KeyE' && (e.target as HTMLElement | null)?.closest?.('button');
          if (this.enabled && !onButton) this.emit('interact');
        } else if (!MOVE_KEYS.has(e.code)) {
          this.emit('key', e.code);
        }
      }
      this.keys.add(e.code);
      // walking with the keyboard on a touch laptop: back to the E prompt and pause hint
      if (MOVE_KEYS.has(e.code)) this.setTouch(false);
      // only while walking: panels need Space to press buttons and arrows to scroll; Space on a focused button is its click
      const onBtn = !!(e.target as HTMLElement | null)?.closest?.('button');
      if (this.enabled && (MOVE_KEYS.has(e.code) || (e.code === 'Space' && !onBtn))) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    // ---- mouse
    target.addEventListener('pointerdown', (e) => {
      // touch is handled by the touchstart path; mouse and pen lock the pointer
      if (e.pointerType === 'touch') return;
      this.setTouch(false);
      if (e.button === 0 && this.enabled && !this.locked) this.requestLock();
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === target;
      this.emit('lockchange', this.locked);
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.locked || this.mouseDrag) {
        this.lookX += e.movementX;
        this.lookY += e.movementY;
      }
    });
    // drag-to-look fallback when pointer lock is refused (e.g. in some embedded browsers)
    target.addEventListener('mousedown', (e) => {
      if (!this.locked && e.button === 2) this.mouseDrag = true;
    });
    window.addEventListener('mouseup', () => (this.mouseDrag = false));
    target.addEventListener('contextmenu', (e) => e.preventDefault());

    // ---- touch
    this.stickEl = document.createElement('div');
    this.stickEl.className = 'touch-stick';
    this.knobEl = document.createElement('div');
    this.knobEl.className = 'touch-knob';
    this.stickEl.appendChild(this.knobEl);
    document.body.appendChild(this.stickEl);
    target.addEventListener('touchstart', (e) => this.onTouchStart(e), { passive: false });
    target.addEventListener('touchmove', (e) => this.onTouchMove(e), { passive: false });
    target.addEventListener('touchend', (e) => this.onTouchEnd(e));
    target.addEventListener('touchcancel', (e) => this.onTouchEnd(e));
  }

  private setTouch(on: boolean) {
    if (this.isTouch === on) return;
    this.isTouch = on;
    this.emit('devicechange', on);
  }

  requestLock() {
    try {
      const p = (this.target as any).requestPointerLock?.({ unadjustedMovement: true });
      if (p && typeof p.catch === 'function') p.catch(() => (this.target as any).requestPointerLock?.());
    } catch {
      /* ignore */
    }
  }

  releaseLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  /** Enable/disable gameplay input (UI modals disable it). */
  setEnabled(on: boolean) {
    this.enabled = on;
    if (!on) {
      this.keys.clear();
      this.stickX = this.stickY = 0;
      this.lookX = this.lookY = 0;
      this.stickEl.classList.remove('on');
      this.releaseLock();
    }
  }

  consumeLook(): { x: number; y: number } {
    const r = { x: this.lookX, y: this.lookY };
    this.lookX = this.lookY = 0;
    return r;
  }

  /** Combined movement axes from keys and stick: x = strafe right, y = forward. */
  axes(): { x: number; y: number; run: boolean } {
    if (!this.enabled) return { x: 0, y: 0, run: false };
    const k = this.keys;
    let x = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let y = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    x += this.stickX;
    y += this.stickY;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    const run = k.has('ShiftLeft') || k.has('ShiftRight') || Math.hypot(this.stickX, this.stickY) > 0.92;
    return { x, y, run };
  }

  private onTouchStart(e: TouchEvent) {
    this.setTouch(true);
    if (!this.enabled) return;
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      if (t.clientX < window.innerWidth * 0.45 && this.stickId === null) {
        this.stickId = t.identifier;
        this.stickOrigin = { x: t.clientX, y: t.clientY };
        this.stickEl.style.left = t.clientX + 'px';
        this.stickEl.style.top = t.clientY + 'px';
        this.knobEl.style.transform = 'translate(-50%, -50%)';
        this.stickEl.classList.add('on');
      } else if (this.dragId === null) {
        this.dragId = t.identifier;
        this.dragLast = { x: t.clientX, y: t.clientY };
      }
    }
  }

  private onTouchMove(e: TouchEvent) {
    if (!this.enabled) return;
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.stickId) {
        const R = 56;
        let dx = t.clientX - this.stickOrigin.x;
        let dy = t.clientY - this.stickOrigin.y;
        const len = Math.hypot(dx, dy);
        if (len > R) {
          dx = (dx / len) * R;
          dy = (dy / len) * R;
        }
        this.stickX = dx / R;
        this.stickY = -dy / R;
        this.knobEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      } else if (t.identifier === this.dragId) {
        this.lookX += (t.clientX - this.dragLast.x) * 1.6;
        this.lookY += (t.clientY - this.dragLast.y) * 1.6;
        this.dragLast = { x: t.clientX, y: t.clientY };
      }
    }
  }

  private onTouchEnd(e: TouchEvent) {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.stickId) {
        this.stickId = null;
        this.stickX = this.stickY = 0;
        this.stickEl.classList.remove('on');
      } else if (t.identifier === this.dragId) {
        this.dragId = null;
      }
    }
  }
}

const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);

function isTyping(e: KeyboardEvent) {
  const el = e.target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}
