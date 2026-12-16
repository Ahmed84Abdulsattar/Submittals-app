import { useCallback, useEffect, useState, useSyncExternalStore, type FocusEvent } from 'react';
import { canAnimate } from '../../lib/motion';

/** How long one tile stays lit before the spotlight cross-fades to the next (mirrors --dur-mosaic-dwell). */
export const MOSAIC_DWELL_MS = 6000;

const REDUCE = '(prefers-reduced-motion: reduce)';

function subscribeMotion(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function')
    return () => undefined;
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

/** Leaving the tiles (pointer out, focus moved outside) releases the hold and the pointed tile. */
function useRelease(setHeld: (held: boolean) => void, setPointed: (index: number | null) => void) {
  const release = useCallback(() => {
    setHeld(false);
    setPointed(null);
  }, [setHeld, setPointed]);
  const onBlur = useCallback(
    (event: FocusEvent<HTMLElement>) => {
      const next = event.relatedTarget;
      if (!(next instanceof Node && event.currentTarget.contains(next))) release();
    },
    [release],
  );
  return { release, onBlur };
}

/**
 * The mosaic spotlight: which tile is lit, and whether the slow cycle runs. It runs only with motion allowed, more
 * than one tile, the tab visible, nothing hovered or focused inside, and not paused by the user (the pause button,
 * WCAG 2.2.2). Hover or focus lights the pointed tile. The server render is static (motion is false there).
 */
export function useMosaicCycle(count: number) {
  const motion = useSyncExternalStore(subscribeMotion, canAnimate, serverFalse);
  const hidden = useSyncExternalStore(subscribeVisibility, isHidden, serverFalse);
  const [auto, setAuto] = useState(0);
  const [pointed, setPointed] = useState<number | null>(null);
  const [held, setHeld] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const canPlay = motion && count > 1;
  const running = canPlay && !held && !hidden && !userPaused;
  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setInterval(() => setAuto((i) => (i + 1) % count), MOSAIC_DWELL_MS);
    return () => window.clearInterval(timer);
  }, [running, count]);

  const { release, onBlur } = useRelease(setHeld, setPointed);
  const point = (index: number) => {
    setPointed(index);
    setAuto(index);
  };
  return {
    lit: pointed ?? (canPlay || count === 1 ? auto % Math.max(count, 1) : null),
    /** The tile in front whatever the motion setting (the carousel shows it; reduced motion only stops the timer). */
    current: pointed ?? auto % Math.max(count, 1),
    running,
    canPlay,
    userPaused,
    togglePaused: () => setUserPaused((p) => !p),
    point,
    /** One step back (-1) or on (+1) from the lit tile, e.g. the carousel's previous / next buttons. */
    go: (delta: number) => {
      setPointed(null);
      setAuto((i) => (((pointed ?? i) + delta) % Math.max(count, 1) + Math.max(count, 1)) % Math.max(count, 1));
    },
    hold: {
      onPointerEnter: () => setHeld(true),
      onPointerLeave: release,
      onFocus: () => setHeld(true),
      onBlur,
    },
  };
}
