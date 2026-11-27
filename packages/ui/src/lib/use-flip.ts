import { useLayoutEffect, useRef, type RefObject } from 'react';
import { canAnimateRich } from './motion';

export interface FlipOptions {
  /** Default 320 ms (--dur-move). */
  duration?: number;
  /** Default --ease-move. */
  easing?: string;
  /** Extra delay per pixel of distance (re-rank: 12 ms per row height ≈ 0.25 ms/px). Default 0. */
  staggerPerPx?: number;
  /** Children to track; default `[data-flip-key]`. */
  selector?: string;
}

const EASE_MOVE = 'cubic-bezier(0.65, 0, 0.35, 1)';

interface Spot {
  x: number;
  y: number;
}
type Spots = Map<string, Spot>;

/** Layout positions (offsetLeft / offsetTop): they ignore transforms, so a FLIP in flight never reads as movement. */
function measure(root: HTMLElement, selector: string): Spots {
  const spots: Spots = new Map();
  for (const el of root.querySelectorAll<HTMLElement>(selector)) {
    const key = el.dataset.flipKey;
    if (key) spots.set(key, { x: el.offsetLeft, y: el.offsetTop });
  }
  return spots;
}

function play(el: HTMLElement, dx: number, dy: number, options: FlipOptions): void {
  if (typeof el.animate !== 'function') return;
  const distance = Math.hypot(dx, dy);
  el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
    duration: options.duration ?? 320,
    easing: options.easing ?? EASE_MOVE,
    delay: (options.staggerPerPx ?? 0) * distance,
    fill: 'backwards',
  });
}

/**
 * FLIP for things already on screen (section 14.4: re-sort, re-rank, toast stack, rows collapsing or expanding).
 * After every commit, each `[data-flip-key]` child that moved animates from its old place with transform only (a
 * commit that moves nothing animates nothing). Positions are layout offsets, so page scroll between
 * renders and transforms in flight do not count as movement. Off without rich motion (reduced motion, data-perf=low).
 */
export function useFlip(root: RefObject<HTMLElement | null>, options: FlipOptions = {}): void {
  const previous = useRef<Spots | null>(null);
  const selector = options.selector ?? '[data-flip-key]';
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const spots = measure(el, selector);
    const before = previous.current;
    previous.current = spots;
    if (!before || !canAnimateRich()) return;
    for (const node of el.querySelectorAll<HTMLElement>(selector)) {
      const key = node.dataset.flipKey;
      const last = key ? before.get(key) : undefined;
      const now = key ? spots.get(key) : undefined;
      if (!last || !now) continue;
      const dx = last.x - now.x;
      const dy = last.y - now.y;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) play(node, dx, dy, options);
    }
  });
}
