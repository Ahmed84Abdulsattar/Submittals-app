/**
 * True when JS-driven animation is allowed: a browser that does not ask for reduced motion.
 * Without `matchMedia` (tests, SSR) it is false, so values and charts show their final state at once.
 */
export function canAnimate(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Rich motion: View Transition shared elements, digit roll and tween, chart stagger, toast stack scaling. Off with
 * reduced motion only (the same rule as `canAnimate`; kept as its own name for the callers).
 */
export const canAnimateRich = (): boolean => canAnimate();
