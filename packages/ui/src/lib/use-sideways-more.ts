import { useEffect, useState } from 'react';

/** Which sides of a sideways scroller still hold content out of view. */
export type SidewaysMore = 'none' | 'start' | 'end' | 'both';

const SLACK = 2;

export function sidewaysMoreOf(el: Pick<HTMLElement, 'scrollLeft' | 'scrollWidth' | 'clientWidth'>): SidewaysMore {
  const before = Math.abs(el.scrollLeft) > SLACK;
  const after = el.scrollWidth - el.clientWidth - Math.abs(el.scrollLeft) > SLACK;
  if (before && after) return 'both';
  if (before) return 'start';
  return after ? 'end' : 'none';
}

/**
 * Tells a scroll area that it is cut off sideways (a wide table on a phone or a small laptop), so it can fade the cut
 * edge: without a cue a table ended at a clean column edge and the columns after it were never found. Re-checks on
 * scroll and when the area or its content changes size. Put the result in `data-more-x` (styled in data-table.css).
 */
export function useSidewaysMore(el: HTMLElement | null): SidewaysMore {
  const [more, setMore] = useState<SidewaysMore>('none');
  useEffect(() => {
    if (!el) return undefined;
    const check = () => setMore(sidewaysMoreOf(el));
    check();
    el.addEventListener('scroll', check, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check);
    observer?.observe(el);
    if (el.firstElementChild) observer?.observe(el.firstElementChild);
    return () => {
      el.removeEventListener('scroll', check);
      observer?.disconnect();
    };
  }, [el]);
  return more;
}
