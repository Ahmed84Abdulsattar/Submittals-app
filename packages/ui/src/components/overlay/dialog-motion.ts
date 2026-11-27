import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { canAnimate, canAnimateRich } from '../../lib/motion';

/** Exit lengths (section 14.4.7): dialog 160 ms, drawer 240 ms. */
export const EXIT_MS = { center: 160, end: 240, start: 240 } as const;

/**
 * Keeps the overlay mounted while it plays its exit, then unmounts. Without motion (reduced motion, tests) it
 * unmounts at once.
 */
export function usePresence(open: boolean, exitMs: number): { mounted: boolean; leaving: boolean } {
  const [animate] = useState(canAnimate);
  const [shown, setShown] = useState(open);
  // Derived during render (not in an effect): opening mounts at once; without motion, closing unmounts at once.
  if (open && !shown) setShown(true);
  if (!open && shown && !animate) setShown(false);
  useEffect(() => {
    if (open || !shown) return undefined;
    const timer = window.setTimeout(() => setShown(false), exitMs);
    return () => window.clearTimeout(timer);
  }, [open, shown, exitMs]);
  return { mounted: shown && (open || animate), leaving: shown && !open };
}

/**
 * Origin-aware dialogs: before the focus trap moves focus, the trigger is still the active element; its centre,
 * relative to the panel, becomes --ui-origin (the scale grows out of the button that opened it).
 */
export function useTriggerOrigin(panel: RefObject<HTMLElement | null>, active: boolean): void {
  useLayoutEffect(() => {
    const el = panel.current;
    const trigger = document.activeElement;
    if (!active || !el || !(trigger instanceof HTMLElement) || el.contains(trigger)) return;
    const t = trigger.getBoundingClientRect();
    const p = el.getBoundingClientRect();
    if (t.width === 0 && t.height === 0) return;
    el.style.setProperty('--ui-origin', `${t.left + t.width / 2 - p.left}px ${t.top + t.height / 2 - p.top}px`);
  }, [active, panel]);
}

function flipHeight(el: HTMLElement, from: DOMRect, to: DOMRect): void {
  if (typeof el.animate !== 'function') return;
  const dy = from.top - to.top;
  const grow = Math.max(0, to.height - from.height);
  const timing = { duration: 320, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' };
  el.animate(
    [
      { transform: `translateY(${dy}px)`, clipPath: `inset(0 0 ${grow}px 0 round 12px)` },
      { transform: 'none', clipPath: 'inset(0 0 0 0 round 12px)' },
    ],
    timing,
  );
  const body = el.querySelector<HTMLElement>('[data-dialog-body]');
  body?.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 200, easing: 'cubic-bezier(0.25, 1, 0.5, 1)' });
}

/**
 * Content height changes inside a dialog (summary → result) animate a clip layer by FLIP, never `height`: the panel
 * slides from its old top and its clip opens from the old height; the content cross-fades in 200 ms.
 */
export function useHeightFlip(panel: RefObject<HTMLElement | null>, active: boolean): void {
  const last = useRef<DOMRect | null>(null);
  useEffect(() => {
    const el = panel.current;
    if (!active || !el || typeof ResizeObserver === 'undefined') return undefined;
    last.current = el.getBoundingClientRect();
    const observer = new ResizeObserver(() => {
      const next = el.getBoundingClientRect();
      const prev = last.current;
      last.current = next;
      if (prev && Math.abs(prev.height - next.height) > 2 && canAnimateRich()) flipHeight(el, prev, next);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [active, panel]);
}
