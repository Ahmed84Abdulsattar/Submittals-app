import { useLayoutEffect, useState } from 'react';

export interface FitViewportOptions {
  /** Pixels to keep free below the element (pagination, page padding, footer). */
  reserve: number;
  /** Never shrink below this height, so a short screen still shows a usable table. */
  min?: number;
}

/**
 * Caps an element's height so it ends inside the browser window. Used by DataTable so a wide table's
 * horizontal scrollbar is visible without scrolling the page down first. Re-measures on window resize
 * and when the page layout above the element changes. Attach `setElement` as the element's ref.
 */
export function useFitViewport<T extends HTMLElement>(
  enabled: boolean,
  { reserve, min = 320 }: FitViewportOptions,
) {
  const [element, setElement] = useState<T | null>(null);
  const [maxHeight, setMaxHeight] = useState<number | undefined>(undefined);

  useLayoutEffect(() => {
    if (!enabled || !element) return undefined;
    const update = () => {
      const top = element.getBoundingClientRect().top + window.scrollY;
      setMaxHeight(Math.max(min, Math.floor(window.innerHeight - top - reserve)));
    };
    update();
    window.addEventListener('resize', update);
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update);
    observer?.observe(document.body);
    return () => {
      window.removeEventListener('resize', update);
      observer?.disconnect();
    };
  }, [enabled, element, reserve, min]);

  return { setElement, maxHeight: enabled ? maxHeight : undefined };
}
