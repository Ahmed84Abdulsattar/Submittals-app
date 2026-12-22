import { useEffect, useRef, useState, useSyncExternalStore, type FocusEvent, type PointerEvent } from 'react';
import { canAnimate } from '../../lib/motion';

/** How long one project stays before the banner moves on by itself. */
export const SLIDE_DWELL_MS = 8000;

/** A touch that travels this far sideways is a swipe to the next or previous slide. */
const SWIPE_PX = 40;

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

interface Step {
  at: number;
  /** The slide shown before this one (it stays underneath while the new one fades in), or null at the start. */
  from: number | null;
}

const NOT_HELD = { hover: false, focus: false, touch: false };

/** What holds the banner still for a moment: a mouse over it, keyboard focus inside it, a finger on it. */
function useHold() {
  const [held, setHeld] = useState(NOT_HELD);
  const set = (part: Partial<typeof NOT_HELD>) => setHeld((h) => ({ ...h, ...part }));
  const handlers = {
    onPointerEnter: (e: PointerEvent<HTMLElement>) => e.pointerType !== 'touch' && set({ hover: true }),
    onPointerLeave: () => set({ hover: false }),
    onFocus: () => set({ focus: true }),
    onBlur: (e: FocusEvent<HTMLElement>) => {
      const next = e.relatedTarget;
      if (!(next instanceof Node && e.currentTarget.contains(next))) set({ focus: false });
    },
  };
  return { held: held.hover || held.focus || held.touch, set, release: () => setHeld(NOT_HELD), handlers };
}

/**
 * Which slide is shown. It moves on by itself every `dwellMs` with motion allowed, more than one slide and the tab
 * visible; it waits while the banner is hovered, focused or touched, and stops for good with the pause button (WCAG
 * 2.2.2). With reduced motion it never plays. The server render is static.
 */
export function useSlideCycle(count: number, dwellMs: number = SLIDE_DWELL_MS) {
  const motion = useSyncExternalStore(subscribeMotion, canAnimate, serverFalse);
  const hidden = useSyncExternalStore(subscribeVisibility, isHidden, serverFalse);
  const [step, setStep] = useState<Step>({ at: 0, from: null });
  const [paused, setPaused] = useState(false);
  const hold = useHold();
  const canPlay = motion && count > 1;
  const running = canPlay && !paused && !hold.held && !hidden;
  const current = count > 0 ? step.at % count : 0;
  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setTimeout(() => setStep((s) => ({ at: (s.at + 1) % count, from: s.at % count })), dwellMs);
    return () => window.clearTimeout(timer);
    // `current`: a slide chosen by hand gets its full time too.
  }, [running, count, dwellMs, current]);
  const show = (index: number) => setStep((s) => ({ at: (index + count) % count, from: s.at % count }));
  const toggle = () => {
    // Play is pressed with the pointer and the focus inside the banner: they must not hold it still.
    if (paused) hold.release();
    setPaused(!paused);
  };
  return {
    current,
    /** The slide to keep under the current one during the cross-fade. */
    previous: step.from !== null && step.from !== current && step.from < count ? step.from : null,
    show,
    /** Auto-play exists here (motion allowed, more than one slide): show the pause / play button. */
    canPlay,
    paused,
    /** Moving on by itself right now. */
    running,
    toggle,
    hold,
  };
}

/** Touch swipe: to the inline start shows the next slide, to the end the previous one. Holds the banner meanwhile. */
export function useSlideSwipe(onStep: (by: 1 | -1) => void, setTouch: (touch: boolean) => void) {
  const from = useRef<{ x: number; y: number } | null>(null);
  /** True right after a swipe, so the click that ends the gesture does not open the project. */
  const swipedRef = useRef(false);
  const end = (e: PointerEvent<HTMLElement>, cancelled: boolean) => {
    const start = from.current;
    from.current = null;
    if (e.pointerType === 'touch') setTouch(false);
    if (!start || cancelled) return;
    const dx = e.clientX - start.x;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) <= Math.abs(e.clientY - start.y)) return;
    swipedRef.current = true;
    onStep(dx < 0 ? 1 : -1);
  };
  return {
    /** True once after a swipe: the caller drops that click. */
    endsSwipe: () => {
      const was = swipedRef.current;
      swipedRef.current = false;
      return was;
    },
    handlers: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.pointerType !== 'touch') return;
        swipedRef.current = false;
        from.current = { x: e.clientX, y: e.clientY };
        setTouch(true);
      },
      onPointerUp: (e: PointerEvent<HTMLElement>) => end(e, false),
      onPointerCancel: (e: PointerEvent<HTMLElement>) => end(e, true),
    },
  };
}
