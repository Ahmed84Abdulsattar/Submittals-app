'use client';

import { Aura } from '@innovo/ui';
import { useEffect } from 'react';

const ATTRIBUTE = 'data-aura-paused';
const REDUCED = '(prefers-reduced-motion: reduce)';
const COARSE = '(pointer: coarse)';
const NARROW = '(max-width: 1279px)';
const PERF_KEY = 'innovo.perf';
const SAMPLE_FRAMES = 45;
const SLOW_FRAME_MS = 20;

/** True while a dialog or drawer is open (they portal into the body with role="dialog"). */
const overlayOpen = (): boolean => document.querySelector('[role="dialog"]') !== null;

/**
 * Pauses the aura drift (glass.css `[data-aura-paused='true']`) while the tab is hidden, while any overlay, drawer or
 * dialog is open, and under reduced motion: the drift moves pixels under blurred surfaces, so it only runs when nothing
 * else needs the GPU (v2-direction §10.1).
 */
function useAuraDriftController(): void {
  useEffect(() => {
    const root = document.documentElement;
    const queries = [window.matchMedia(REDUCED), window.matchMedia(COARSE), window.matchMedia(NARROW)];
    const update = () => {
      const paused = document.hidden || queries.some((q) => q.matches) || overlayOpen();
      if (paused) root.setAttribute(ATTRIBUTE, 'true');
      else root.removeAttribute(ATTRIBUTE);
    };
    const portals = new MutationObserver(update);
    portals.observe(document.body, { childList: true });
    document.addEventListener('visibilitychange', update);
    for (const q of queries) q.addEventListener('change', update);
    update();
    return () => {
      portals.disconnect();
      document.removeEventListener('visibilitychange', update);
      for (const q of queries) q.removeEventListener('change', update);
      root.removeAttribute(ATTRIBUTE);
    };
  }, []);
}

/**
 * Frame-time guard (v3 §12.8): the first entrance is sampled; an average frame above 20 ms sets `html[data-perf=low]`
 * (no drift, no glare, no stagger) and remembers it, so slow machines never pay for the effects again.
 */
function usePerfGuard(): void {
  useEffect(() => {
    const root = document.documentElement;
    if (window.localStorage.getItem(PERF_KEY) === 'low') return root.setAttribute('data-perf', 'low');
    let last = 0;
    let frames = 0;
    let total = 0;
    let handle = 0;
    const tick = (now: number) => {
      if (document.hidden) {
        last = 0; // a hidden tab is not a slow frame
      } else if (last > 0) {
        total += now - last;
        frames += 1;
      }
      last = now;
      if (frames < SAMPLE_FRAMES) return void (handle = requestAnimationFrame(tick));
      if (total / frames <= SLOW_FRAME_MS) return;
      root.setAttribute('data-perf', 'low');
      window.localStorage.setItem(PERF_KEY, 'low');
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, []);
}

/** Client wrapper (the server-rendered root layout must not import the `@innovo/ui` barrel) plus the drift controller. */
export function AuraBackdrop() {
  useAuraDriftController();
  usePerfGuard();
  return <Aura />;
}
