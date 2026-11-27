import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';

type Segments = RefObject<(HTMLButtonElement | null)[]>;

/** Calls `measure` now, whenever `key` changes and whenever the track resizes (the latest `measure` each time). */
function useTrackResize(track: RefObject<HTMLDivElement | null>, active: boolean, measure: () => void, key: string) {
  const latest = useRef(measure);
  useLayoutEffect(() => {
    latest.current = measure;
  });
  useLayoutEffect(() => {
    const el = track.current;
    if (!active || !el) return undefined;
    const run = () => latest.current();
    run();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(run);
    observer.observe(el);
    if (el.parentElement) observer.observe(el.parentElement);
    return () => observer.disconnect();
  }, [track, active, key]);
}

/** Content fit: the thumb takes the selected segment's measured box (re-measured when the track resizes). */
export function useContentThumb(track: RefObject<HTMLDivElement | null>, refs: Segments, at: number, active: boolean): CSSProperties | null {
  const [box, setBox] = useState<{ left: number; width: number } | null>(null);
  useTrackResize(track, active, () => {
    const seg = refs.current[at];
    if (seg) setBox({ left: seg.offsetLeft, width: seg.offsetWidth });
  }, String(at));
  if (!active) return null;
  // 0.25rem = the thumb's start-1 inset; hidden until the first measurement.
  return box ? { inlineSize: box.width, transform: `translateX(calc(${box.left}px - 0.25rem))` } : { opacity: 0 };
}

/** Width the segments need at the default density: equal fit = n × the widest, content fit = their sum (+ track edge). */
function neededWidth(segments: readonly HTMLButtonElement[], content: boolean): number {
  const widths = segments.map((s) => s.scrollWidth);
  const total = content ? widths.reduce((a, b) => a + b, 0) : Math.max(0, ...widths) * widths.length;
  return total + 10;
}

/**
 * D45: true while the labels do not fit the track (a segment's text spills out of its box, e.g. "Shop Drawings" at
 * 360 px). It stays true until the track is again as wide as the default layout needed, so it never flickers.
 */
export function useTightFit(track: RefObject<HTMLDivElement | null>, refs: Segments, content: boolean): boolean {
  const [tight, setTight] = useState(false);
  const needed = useRef(0);
  useTrackResize(track, true, () => {
    const el = track.current;
    const segments = refs.current.filter((s): s is HTMLButtonElement => s !== null);
    if (!el || segments.length === 0) return;
    if (tight) {
      if (el.clientWidth >= needed.current) setTight(false);
      return;
    }
    const parent = el.parentElement;
    const spills =
      segments.some((s) => s.scrollWidth > s.clientWidth + 1) ||
      el.scrollWidth > el.clientWidth + 1 ||
      (parent !== null && el.offsetWidth > parent.clientWidth + 1);
    if (!spills) return;
    needed.current = neededWidth(segments, content);
    setTight(true);
  }, `${content}-${tight}`);
  return tight;
}
