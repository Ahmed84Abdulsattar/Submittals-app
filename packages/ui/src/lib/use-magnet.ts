import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { canAnimateRich, hasFinePointer } from './motion';

/** Section 14.4.6: up to 3 px x / 2 px y for the button, a further 1 px for the label (parallax). */
const MAX = { x: 3, y: 2, label: 1 } as const;

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/**
 * Magnetic primary CTA: writes --mag-x / --mag-y (and the label's extra offset) in rAF from the pointer position, and
 * sets data-sheen to the side the pointer entered so the sheen sweeps from there once per hover. Fine pointers with
 * rich motion only; otherwise the handlers do nothing. CSS (`.ui-magnet` in interaction.css) does the easing.
 */
export function useMagnet(enabled: boolean) {
  const frame = useRef(0);
  const allowed = () => enabled && canAnimateRich() && hasFinePointer();

  const onPointerEnter = (e: ReactPointerEvent<HTMLElement>) => {
    if (!allowed()) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.dataset.sheen = e.clientX < r.left + r.width / 2 ? 'start' : 'end';
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    if (!allowed()) return;
    const el = e.currentTarget;
    const { clientX, clientY } = e;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const r = el.getBoundingClientRect();
      const nx = clamp((clientX - (r.left + r.width / 2)) / (r.width / 2));
      const ny = clamp((clientY - (r.top + r.height / 2)) / (r.height / 2));
      el.style.setProperty('--mag-x', `${(nx * MAX.x).toFixed(2)}px`);
      el.style.setProperty('--mag-y', `${(ny * MAX.y).toFixed(2)}px`);
      el.style.setProperty('--mag-label-x', `${(nx * MAX.label).toFixed(2)}px`);
      el.style.setProperty('--mag-label-y', `${(ny * MAX.label).toFixed(2)}px`);
    });
  };
  const onPointerLeave = (e: ReactPointerEvent<HTMLElement>) => {
    cancelAnimationFrame(frame.current);
    const el = e.currentTarget;
    for (const v of ['--mag-x', '--mag-y', '--mag-label-x', '--mag-label-y']) el.style.removeProperty(v);
    delete el.dataset.sheen;
  };
  return { onPointerEnter, onPointerMove, onPointerLeave };
}
