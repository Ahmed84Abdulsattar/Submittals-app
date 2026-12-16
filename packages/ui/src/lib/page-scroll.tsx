import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { cx } from './cx';
import { EdgeCues } from './edge-cues';
import { useSidewaysMore } from './use-sideways-more';

export interface PageScrollProps {
  /** Accessible name used only when the sideways scroll area is active, e.g. "Submittal register (scrollable)". */
  label: string;
  /** Sticky offset of the header while the page scrolls (CSS length). Exposed as --ui-sticky-top; 0px in the sideways-scroll fallback. */
  offset?: string;
  children: ReactNode;
}

/**
 * Wrapper for a table that scrolls with the page. `overflow-x: clip` does not create a scroll container, so a
 * `position: sticky` header sticks to the viewport. If the table is wider than its card the wrapper switches to
 * `overflow-x: auto` (focusable, so keyboard users can scroll it); a sticky header then sticks to that area, because
 * CSS cannot scroll sideways and keep a viewport-sticky header at the same time.
 */
export function PageScroll({ label, offset = '0px', children }: PageScrollProps) {
  const box = useRef<HTMLDivElement>(null);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const moreX = useSidewaysMore(scroller);
  const sentinel = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    setScroller(el);
    const measure = () => setWide(el.scrollWidth > el.clientWidth + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, []);
  const scrolled = useHeadSentinel(sentinel);
  // tabIndex via spread, as in ScrollRegion: this is a scroller, not a decorative focus stop.
  const focusable = wide ? { tabIndex: 0, role: 'region', 'aria-label': label } : {};
  return (
    <EdgeCues>
    <div
      ref={box}
      data-wide={wide}
      // The cut edge is marked only while the table is wider than its card.
      data-more-x={wide ? moreX : 'none'}
      data-scrolled={scrolled}
      // In the sideways-scroll fallback the header sticks to this area, so the page offset must not apply.
      style={{ ['--ui-sticky-top' as string]: wide ? '0px' : offset }}
      {...focusable}
      className={cx(
        'ui-focus relative',
        wide ? 'overflow-x-auto focus-visible:-outline-offset-2' : 'overflow-x-clip',
      )}
    >
      <div ref={sentinel} aria-hidden="true" className="ui-head-sentinel" />
      {children}
    </div>
    </EdgeCues>
  );
}

/**
 * True once rows are under the sticky header (section 14.4.8): a 1 px sentinel sits at the sticky offset above the
 * table; when it leaves the top of the viewport the header gets its shadow. No IntersectionObserver: never true.
 */
function useHeadSentinel(sentinel: RefObject<HTMLDivElement | null>): boolean {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setScrolled(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [sentinel]);
  return scrolled;
}
