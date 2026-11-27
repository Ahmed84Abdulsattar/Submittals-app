'use client';

import { useLayoutEffect, useRef, useState } from 'react';

/**
 * Width (px) from which the register shows Category and Subcontractor as their own columns. Below it (the side panel
 * open at 1440, tablets) they move under the title, so the table never scrolls sideways (v2-direction 14.3).
 */
export const WIDE_TABLE_PX = 1240;

/** True while the element is at least `min` px wide. Measured before paint, so the columns never visibly jump. */
export function useWide<T extends HTMLElement>(min: number = WIDE_TABLE_PX): { ref: React.RefObject<T | null>; wide: boolean } {
  const ref = useRef<T | null>(null);
  const [wide, setWide] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setWide(el.getBoundingClientRect().width >= min);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWide(entry.contentRect.width >= min);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [min]);
  return { ref, wide };
}
