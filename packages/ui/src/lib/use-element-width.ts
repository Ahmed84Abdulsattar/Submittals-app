import { useEffect, useRef, useState, type RefObject } from 'react';

/**
 * Width in px of the element behind the returned ref, kept current with a ResizeObserver (debounced to the next
 * animation frame, so a drag-resize does not re-render per pixel). 0 until measured, and in jsdom.
 */
export function useElementWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setWidth(el.getBoundingClientRect().width);
    let frame = 0;
    const observer = new ResizeObserver((entries) => {
      cancelAnimationFrame(frame);
      const next = entries[0]?.contentRect.width;
      if (next !== undefined) frame = requestAnimationFrame(() => setWidth(next));
    });
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);
  return [ref, width];
}
