/** Toast, popover, drawer and dialog. Escape closes, focus moves in and back, the drawer traps Tab. */
import { h, icon, uid, type Child } from '../core/dom';
import { button } from './controls';

let toastHost: HTMLElement | null = null;

/** Short message at the bottom (polite live region). */
export function toast(message: string, tone: 'ok' | 'info' | 'danger' = 'ok'): void {
  if (toastHost === null) {
    toastHost = h('div', { class: 'toast-host', role: 'status', 'aria-live': 'polite' });
    document.body.append(toastHost);
  }
  const el = h(
    'div',
    { class: ['toast', `tone-${tone}`] },
    icon(tone === 'danger' ? 'alert' : tone === 'info' ? 'info' : 'check-circle', 18),
    h('span', null, message),
  );
  toastHost.append(el);
  window.setTimeout(() => el.classList.add('leaving'), 3200);
  window.setTimeout(() => el.remove(), 3600);
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

function trapTab(panel: HTMLElement, e: KeyboardEvent): void {
  if (e.key !== 'Tab') return;
  const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null);
  const first = items[0];
  const last = items[items.length - 1];
  if (first === undefined || last === undefined) return;
  if (e.shiftKey && document.activeElement === first) {
    last.focus();
    e.preventDefault();
  } else if (!e.shiftKey && document.activeElement === last) {
    first.focus();
    e.preventDefault();
  }
}

let openPopover: { close: () => void } | null = null;

/** Popover anchored under `anchor` (click toggles; Escape or a click outside closes). */
export function popover(anchor: HTMLElement, content: Child, o: { readonly label?: string } = {}): { close: () => void } {
  openPopover?.close();
  const id = uid('pop');
  const panel = h('div', { id, class: 'popover glass-overlay', role: 'dialog', 'aria-label': o.label ?? 'Details', tabindex: '-1' }, content);
  document.body.append(panel);
  const place = () => {
    const r = anchor.getBoundingClientRect();
    const w = Math.min(340, window.innerWidth - 16);
    panel.style.width = `${w}px`;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
    const below = r.bottom + 8 + panel.offsetHeight < window.innerHeight;
    panel.style.left = `${left + window.scrollX}px`;
    panel.style.top = `${(below ? r.bottom + 8 : r.top - panel.offsetHeight - 8) + window.scrollY}px`;
  };
  place();
  anchor.setAttribute('aria-expanded', 'true');
  anchor.setAttribute('aria-controls', id);
  const onDoc = (e: Event) => {
    if (!panel.contains(e.target as Node) && !anchor.contains(e.target as Node)) close();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      close();
      anchor.focus();
    }
  };
  const close = () => {
    panel.remove();
    anchor.setAttribute('aria-expanded', 'false');
    document.removeEventListener('mousedown', onDoc);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', place);
    if (openPopover === handle) openPopover = null;
  };
  const handle = { close };
  openPopover = handle;
  window.setTimeout(() => document.addEventListener('mousedown', onDoc), 0);
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', place);
  panel.focus();
  return handle;
}

export interface DrawerOptions {
  readonly title: Child;
  readonly subtitle?: Child;
  readonly body: Child;
  readonly footer?: Child;
  /** ↑ / ↓ (and the buttons) move to the previous / next record. */
  readonly onPrev?: () => void;
  readonly onNext?: () => void;
  readonly onClose?: () => void;
  readonly width?: 'md' | 'lg';
}

let current: { close: () => void; returnTo: HTMLElement | null } | null = null;

/** Side drawer over a scrim. Re-opening replaces the open drawer (prev / next keep the slot). */
export function openDrawer(o: DrawerOptions): { close: () => void; panel: HTMLElement } {
  const prev = current;
  const restore = prev === null ? (document.activeElement as HTMLElement | null) : prev.returnTo;
  // Replacing the open drawer (prev / next): the old one only leaves the DOM, focus and onClose stay with the slot.
  current = null;
  prev?.close();
  const titleId = uid('dt');
  const nav = o.onPrev || o.onNext
    ? h('div', { class: 'drawer-nav' },
        button(null, { icon: 'chevron-up', label: 'Previous (↑)', size: 'sm', variant: 'ghost', disabled: !o.onPrev, onClick: () => o.onPrev?.() }),
        button(null, { icon: 'chevron-down', label: 'Next (↓)', size: 'sm', variant: 'ghost', disabled: !o.onNext, onClick: () => o.onNext?.() }))
    : null;
  const closeBtn = button(null, { icon: 'x', label: 'Close', variant: 'ghost', onClick: () => close() });
  const panel = h(
    'aside',
    { class: ['drawer glass-overlay', o.width === 'lg' && 'drawer-lg'], role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
    h('header', { class: 'drawer-head' },
      h('div', { class: 'drawer-titles' }, h('h2', { id: titleId, class: 'drawer-title' }, o.title), o.subtitle ? h('p', { class: 'drawer-sub' }, o.subtitle) : null),
      nav, closeBtn),
    h('div', { class: 'drawer-body' }, o.body),
    o.footer ? h('footer', { class: 'drawer-foot' }, o.footer) : null,
  );
  const scrim = h('div', { class: 'scrim', on: { click: () => close() } });
  const onKey = (e: KeyboardEvent) => {
    const typing = (e.target as HTMLElement).closest('input,textarea,select');
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowUp' && o.onPrev && !typing) { e.preventDefault(); o.onPrev(); }
    else if (e.key === 'ArrowDown' && o.onNext && !typing) { e.preventDefault(); o.onNext(); }
    else trapTab(panel, e);
  };
  const close = () => {
    scrim.remove();
    panel.remove();
    document.removeEventListener('keydown', onKey);
    if (current === handle) {
      current = null;
      document.body.classList.remove('has-drawer');
      restore?.focus();
      o.onClose?.();
    }
  };
  const handle = { close, returnTo: restore };
  current = handle;
  document.body.classList.add('has-drawer');
  document.body.append(scrim, panel);
  document.addEventListener('keydown', onKey);
  closeBtn.focus();
  return { close, panel };
}

/** Closes any drawer and popover without their callbacks (used when the page changes). */
export function dismissOverlays(): void {
  const prev = current;
  current = null;
  prev?.close();
  document.body.classList.remove('has-drawer');
  openPopover?.close();
  for (const el of document.querySelectorAll('.scrim-center')) el.remove();
}

/** Modal dialog with actions; resolves via the callbacks. */
export function openDialog(o: { readonly title: string; readonly body: Child; readonly actions: (close: () => void) => Child }): { close: () => void } {
  const titleId = uid('dlg');
  const returnTo = document.activeElement as HTMLElement | null;
  const panel = h('div', { class: 'dialog glass-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
    h('h2', { id: titleId, class: 'dialog-title' }, o.title),
    h('div', { class: 'dialog-body' }, o.body));
  const scrim = h('div', { class: 'scrim scrim-center' }, panel);
  const onKey = (e: KeyboardEvent) => (e.key === 'Escape' ? close() : trapTab(panel, e));
  const close = () => {
    scrim.remove();
    document.removeEventListener('keydown', onKey);
    returnTo?.focus();
  };
  panel.append(h('div', { class: 'dialog-actions' }, o.actions(close)));
  scrim.addEventListener('mousedown', (e) => { if (e.target === scrim) close(); });
  document.body.append(scrim);
  document.addEventListener('keydown', onKey);
  panel.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  return { close };
}

/** Tabs inside a drawer or card: returns the tab strip and the panel element. */
export function tabs(items: readonly { readonly label: string; readonly render: () => Child }[], initial = 0): HTMLElement {
  const panel = h('div', { class: 'tab-panel', role: 'tabpanel' });
  const strip = h('div', { class: 'tabs', role: 'tablist' });
  const select = (i: number) => {
    [...strip.children].forEach((b, j) => {
      b.setAttribute('aria-selected', String(i === j));
      b.setAttribute('tabindex', i === j ? '0' : '-1');
    });
    panel.replaceChildren();
    const item = items[i];
    if (item) {
      const out = item.render();
      if (out !== null && out !== undefined && out !== false) panel.append(...(Array.isArray(out) ? out : [out]) as Node[]);
    }
  };
  items.forEach((item, i) =>
    strip.append(h('button', { type: 'button', role: 'tab', class: 'tab', on: { click: () => select(i) } }, item.label)),
  );
  strip.addEventListener('keydown', (e) => {
    const n = items.length;
    const at = [...strip.children].findIndex((b) => b.getAttribute('aria-selected') === 'true');
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const next = (at + (e.key === 'ArrowRight' ? 1 : n - 1)) % n;
      select(next);
      (strip.children[next] as HTMLElement).focus();
    }
  });
  select(initial);
  return h('div', { class: 'tabs-wrap' }, strip, panel);
}
