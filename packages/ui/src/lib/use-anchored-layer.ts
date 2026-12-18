import { useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';

export interface LayerRules {
  /** Which edge of the anchor the layer lines up with. Default start. */
  align?: 'start' | 'end';
  /** Space between the anchor and the layer (default 4). */
  gap?: number;
  /** Space kept to the edges of the window (default 8). */
  edge?: number;
  /** Width of the layer, from the width of its anchor. Without it the layer is as wide as its content. */
  width?: (anchorWidth: number) => number;
  /** With less room than this under the anchor, and more above it, the layer opens upwards. Default 0: never. */
  need?: number;
}

export interface LayerPlace {
  top: number;
  left?: number;
  right?: number;
  width?: number;
  /** The layer stands over its anchor: `top` is then its lower edge. */
  up: boolean;
  /** Height free on the side it opens to. */
  room: number;
}

const GAP = 4;
const EDGE = 8;

export function placeLayer(anchor: HTMLElement, { align = 'start', gap = GAP, edge = EDGE, width, need = 0 }: LayerRules): LayerPlace {
  const r = anchor.getBoundingClientRect();
  const below = window.innerHeight - r.bottom - gap - edge;
  const above = r.top - gap - edge;
  const up = below < need && above > below;
  const wide = width?.(r.width);
  return {
    top: up ? r.top - gap : r.bottom + gap,
    ...(align === 'end'
      ? { right: Math.max(edge, window.innerWidth - r.right) }
      : { left: Math.max(edge, Math.min(r.left, window.innerWidth - (wide ?? 0) - edge)) }),
    ...(wide === undefined ? {} : { width: wide }),
    up,
    room: up ? above : below,
  };
}

/** The place as styles of a `position: fixed` layer. */
export const layerStyle = ({ top, left, right, width, up }: LayerPlace): CSSProperties => ({
  top,
  left,
  right,
  width,
  ...(up ? { translate: '0 -100%' } : null),
});

const same = (a: LayerPlace, b: LayerPlace): boolean =>
  a.top === b.top && a.left === b.left && a.right === b.right && a.width === b.width && a.up === b.up && a.room === b.room;

/**
 * Where a portalled, `position: fixed` layer (list, menu, popover) stands beside its anchor. Call `measure` in the event
 * that opens it; while it is open it follows its anchor when anything scrolls. On a resize it is closed (`onResize`), or
 * follows as well when no `onResize` is given.
 */
export function useAnchoredLayer(open: boolean, anchor: RefObject<HTMLElement | null>, rules: LayerRules, onResize?: () => void) {
  const [place, setPlace] = useState<LayerPlace | null>(null);
  const latest = useRef({ rules, onResize });
  useEffect(() => {
    latest.current = { rules, onResize };
  });
  const measure = useCallback(() => {
    if (!anchor.current) return;
    const next = placeLayer(anchor.current, latest.current.rules);
    setPlace((now) => (now && same(now, next) ? now : next));
  }, [anchor]);
  useEffect(() => {
    if (!open) return undefined;
    const resized = () => (latest.current.onResize ?? measure)();
    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', resized);
    return () => {
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', resized);
    };
  }, [open, measure]);
  return { place, measure };
}
