import { useEffect, useState, useSyncExternalStore, type FocusEvent } from 'react';
import { canAnimate } from '../../lib/motion';

/** How long one project stays before the banner moves on by itself. */
export const SLIDE_DWELL_MS = 6000;

const REDUCE = '(prefers-reduced-motion: reduce)';

function subscribeMotion(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => undefined;
  const query = window.matchMedia(REDUCE);
  query.addEventListener?.('change', onChange);
  return () => query.removeEventListener?.('change', onChange);
}

function subscribeVisibility(onChange: () => void): () => void {
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
}

const isHidden = () => document.visibilityState === 'hidden';
const serverFalse = () => false;

/**
 * Which slide is shown. It moves on by itself with motion allowed, more than one slide, the tab visible and nothing
 * hovered or focused inside. Choosing a slide by hand stops it for this visit of the page: the way to stop moving
 * content without a pause button (WCAG 2.2.2). The server render is static.
 */
export function useSlideCycle(count: number) {
  const motion = useSyncExternalStore(subscribeMotion, canAnimate, serverFalse);
  const hidden = useSyncExternalStore(subscribeVisibility, isHidden, serverFalse);
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  const [chosen, setChosen] = useState(false);
  const running = motion && count > 1 && !held && !hidden && !chosen;
  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setInterval(() => setAt((i) => (i + 1) % count), SLIDE_DWELL_MS);
    return () => window.clearInterval(timer);
  }, [running, count]);
  const current = count > 0 ? at % count : 0;
  const show = (index: number) => {
    setChosen(true);
    setAt((index + count) % count);
  };
  return {
    current,
    show,
    hold: {
      onPointerEnter: () => setHeld(true),
      onPointerLeave: () => setHeld(false),
      onFocus: () => setHeld(true),
      onBlur: (event: FocusEvent<HTMLElement>) => {
        const next = event.relatedTarget;
        if (!(next instanceof Node && event.currentTarget.contains(next))) setHeld(false);
      },
    },
  };
}
