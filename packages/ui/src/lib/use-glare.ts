import { useEffect, type RefObject } from 'react';
import { canAnimate } from './motion';

/**
 * Pointer-following glare for `.ui-hero-tile`: writes the pointer position to --mx / --my on the element
 * in requestAnimationFrame (no React re-render). Does nothing for coarse pointers, without matchMedia, or
 * under reduced motion (the CSS also hides the layer then).
 */
export function useGlare(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el || !canAnimate() || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      return undefined;
    }
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = el.getBoundingClientRect();
        el.style.setProperty('--mx', `${e.clientX - box.left}px`);
        el.style.setProperty('--my', `${e.clientY - box.top}px`);
      });
    };
    el.addEventListener('pointermove', onMove);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('pointermove', onMove);
    };
  }, [ref]);
}
