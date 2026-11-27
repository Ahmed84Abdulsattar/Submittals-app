import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import { cx } from '../../lib/cx';
import { canAnimate } from '../../lib/motion';

export interface RevealProps {
  /** Position in a group: each step waits `step` ms longer, so a row of cards cascades. Only the first 8 stagger. */
  index?: number;
  /** Delay per index step in ms (default 50; pass 40 for the hero tiles so six land within 200 ms). */
  step?: number;
  className?: string;
  children: ReactNode;
}

/** The first 8 items are staggered; later ones land together with the 8th. */
const MAX_STAGGER_INDEX = 7;
/**
 * Any intersection counts (0); 0.2 is kept so a short card still waits until a fifth of it shows when it scrolls in
 * from below. A block taller than the viewport can never reach 20 %, so 0 is what reveals it (audit D54).
 */
export const REVEAL_THRESHOLDS = [0, 0.2];
/** Safety net: whatever the observer does, content is visible after this many ms. */
export const REVEAL_SAFETY_MS = 600;

/** True when any part of the element is inside the viewport right now. */
function inViewNow(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  const h = window.innerHeight || document.documentElement.clientHeight;
  const w = window.innerWidth || document.documentElement.clientWidth;
  return r.bottom > 0 && r.top < h && r.right > 0 && r.left < w;
}

/** True once the element has entered the viewport; stays true (it never replays on scroll back). */
function useSeenOnce(): [RefObject<HTMLDivElement | null>, boolean] {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(
    () => !canAnimate() || typeof IntersectionObserver === 'undefined',
  );
  useEffect(() => {
    const el = ref.current;
    if (seen || !el) return undefined;
    if (inViewNow(el)) {
      setSeen(true);
      return undefined;
    }
    const show = () => setSeen(true);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting || e.intersectionRatio > 0)) {
          show();
          observer.disconnect();
        }
      },
      { threshold: REVEAL_THRESHOLDS },
    );
    observer.observe(el);
    const timer = window.setTimeout(show, REVEAL_SAFETY_MS);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [seen]);
  return [ref, seen];
}

/**
 * Rises 12 px and fades in (450 ms spring) the first time it comes into view, staggered 50 ms per index (first 8).
 * Content is never hidden for long: already in view on mount = visible at once, any intersection counts (a block
 * taller than the viewport too), and a 600 ms safety timeout shows it whatever the observer does. It runs once:
 * scrolling back, refetching or changing a filter never replays it. With reduced motion, or without
 * IntersectionObserver, the children are simply there. It renders a div, so give it the layout classes the child would
 * have had (e.g. h-full).
 */
export function Reveal({ index = 0, step = 50, className, children }: RevealProps) {
  const [ref, seen] = useSeenOnce();
  const style = { '--ui-delay': `${Math.min(index, MAX_STAGGER_INDEX) * step}ms` } as CSSProperties;
  return (
    <div
      ref={ref}
      style={style}
      data-pending={seen ? undefined : 'true'}
      className={cx('ui-reveal', className)}
    >
      {children}
    </div>
  );
}
