/**
 * True when JS-driven animation is allowed: a browser that does not ask for reduced motion.
 * Without `matchMedia` (tests, SSR) it is false, so values and charts show their final state at once.
 */
export function canAnimate(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** The v3 section 12.8 frame-time guard sets `html[data-perf=low]` (apps/web aura backdrop). */
export function isLowPerf(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.dataset.perf === 'low';
}

/**
 * Rich motion (v4 section 14.4.9): magnet, View Transition shared elements, digit roll and tween, chart stagger,
 * scan line, toast stack scaling. Off with reduced motion and with `data-perf=low`.
 */
export const canAnimateRich = (): boolean => canAnimate() && !isLowPerf();

/** True on a fine pointer that can hover (no magnet, glare or lift on touch). */
export function hasFinePointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}
