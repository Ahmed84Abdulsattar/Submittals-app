import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

/**
 * Page entrance v4 (section 14.4.2, D29). One conductor (`PageEntrance`, rendered once by the shell around the page)
 * and step markers (`entranceStep`) that pages put on their blocks. Order and distance decrease with depth: the
 * title settles first and moves least, the toolbar only fades (targets never move under the pointer), surfaces rise
 * by grid row. Back / forward and a return within 30 s play a 160 ms fade only. Refetch, filter and theme changes never
 * replay it: the conductor settles 1 s after a route change and later content mounts without an entrance.
 */
export type EntranceMode = 'full' | 'fast' | 'none';
export type EntranceStepName = 'title' | 'toolbar' | 'primary' | 'surface' | 'table-row';

export interface EntranceStepOptions {
  /** title: cell index (30 ms apart); table-row: row index (16 ms apart, rows 9+ land with the 8th). */
  index?: number;
  /** surface: grid row (40 ms apart, max 4 rows) and column (the end-side card 30 ms after the start-side one). */
  row?: number;
  col?: number;
}

export interface EntranceStepProps {
  'data-entrance-step': EntranceStepName;
  style?: CSSProperties;
}

/** Spread on a block: `<section {...entranceStep('surface', { row: 1, col: 1 })}>`. Merge `style` yourself if needed. */
export function entranceStep(step: EntranceStepName, options: EntranceStepOptions = {}): EntranceStepProps {
  const vars: Record<string, number> = {};
  if (options.index !== undefined) vars['--entrance-i'] = options.index;
  if (options.row !== undefined) vars['--entrance-row'] = options.row;
  if (options.col !== undefined) vars['--entrance-col'] = options.col;
  return Object.keys(vars).length
    ? { 'data-entrance-step': step, style: vars as CSSProperties }
    : { 'data-entrance-step': step };
}

/** A return to the same route within this window plays the fast path. */
export const FAST_PATH_WINDOW_MS = 30_000;
/** After this the conductor settles: content that mounts later (data, filters) has no entrance. */
export const SETTLE_MS = 1000;

const visits = new Map<string, number>();
let poppedAt = Number.NEGATIVE_INFINITY;

/** Full on a first visit, fast on back / forward or a return within 30 s (call once per route change). */
export function entranceModeFor(routeKey: string, now = Date.now()): EntranceMode {
  const last = visits.get(routeKey);
  visits.set(routeKey, now);
  const back = now - poppedAt < 1000;
  poppedAt = Number.NEGATIVE_INFINITY;
  return back || (last !== undefined && now - last < FAST_PATH_WINDOW_MS) ? 'fast' : 'full';
}

/** Test helper: forget visits. */
export function resetEntranceHistory(): void {
  visits.clear();
  poppedAt = Number.NEGATIVE_INFINITY;
}

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export interface PageEntranceProps {
  /** The route (pathname). Search-param changes must not change it, so filters never replay the entrance. */
  routeKey: string;
  /** Force a mode (fe-shell's conductor may decide itself); default: `entranceModeFor(routeKey)`. */
  mode?: EntranceMode;
  className?: string;
  children: ReactNode;
}

/** The conductor: sets `data-entrance` before paint on every route change; CSS in entrance.css does the rest. */
export function PageEntrance({ routeKey, mode, className, children }: PageEntranceProps) {
  const [state, setState] = useState<EntranceMode | 'settled'>(mode ?? 'full');
  // The mode is computed once per route (StrictMode runs effects twice; a second call would read as a return visit).
  const decided = useRef<{ key: string; mode: EntranceMode } | null>(null);
  useEffect(() => {
    const onPop = () => {
      poppedAt = Date.now();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useIsoLayoutEffect(() => {
    if (decided.current?.key !== routeKey) decided.current = { key: routeKey, mode: entranceModeFor(routeKey) };
    setState(mode ?? decided.current.mode);
    const timer = window.setTimeout(() => setState('settled'), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [routeKey, mode]);
  return (
    <div data-entrance={state} className={className}>
      {children}
    </div>
  );
}
