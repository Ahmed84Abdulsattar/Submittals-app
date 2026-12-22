import { useEffect, useRef, useState } from 'react';

/**
 * True while a sticky bar sits at its sticky offset (it is "stuck"). The bar itself is observed, so no sentinel element
 * stands before it (an extra element would add a gap in a page's flex column): with the root's top edge moved 1 px
 * below the offset, a stuck bar is cut by it. A bar that is not sticky (phones, pages with the scope bar) is never stuck.
 */
export function useStuck<T extends HTMLElement>(): { bar: React.RefObject<T | null>; stuck: boolean } {
  const bar = useRef<T | null>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = bar.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const style = getComputedStyle(el);
    const top = Number.parseFloat(style.top);
    if (style.position !== 'sticky' || Number.isNaN(top)) return;
    const observer = new IntersectionObserver(
      ([entry]) => setStuck(entry ? entry.intersectionRatio < 1 && entry.boundingClientRect.top <= top + 1 : false),
      { rootMargin: `-${top + 1}px 0px 0px 0px`, threshold: [1] },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { bar, stuck };
}
