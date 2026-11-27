import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * One sliding highlight for a list (v2-direction section 14.4.7 / 14.5): a single element moves (translateY, 120 ms
 * quart) to the active row instead of per-item backgrounds. `container` must be the rows' offset parent
 * (`position: relative`); the active row is found by id. The first placement does not animate.
 * Style the returned element with the `ui-slide-hl` class (interaction.css); reduced motion jumps.
 */
export function useSlidingHighlight<T extends HTMLElement = HTMLSpanElement>(
  container: RefObject<HTMLElement | null>,
  activeId: string | null | undefined,
): RefObject<T | null> {
  const highlight = useRef<T>(null);
  useLayoutEffect(() => {
    const el = highlight.current;
    const root = container.current;
    if (!el || !root) return;
    const found = activeId ? root.ownerDocument.getElementById(activeId) : null;
    const row = found && root.contains(found) ? found : null;
    if (!row) {
      el.style.opacity = '0';
      delete el.dataset.placed;
      return;
    }
    el.style.transform = `translateY(${row.offsetTop}px)`;
    el.style.blockSize = `${row.offsetHeight}px`;
    el.style.opacity = '1';
    // Enable the transition only after the first placement has painted.
    if (!el.dataset.placed) requestAnimationFrame(() => (el.dataset.placed = 'true'));
  });
  return highlight;
}
