import { useRef, type PointerEvent as ReactPointerEvent } from 'react';

export interface SwipeOptions {
  /** Axis the gesture follows: x (toasts, to the inline end) or y (bottom sheet, downwards). */
  axis: 'x' | 'y';
  /** Share of the element's size that dismisses on release (toast 0.4, sheet 0.3). */
  distance: number;
  /** Release velocity in px/ms that dismisses (toast 0.11, sheet 0.4). */
  velocity: number;
  /** Resistance when dragging the other way (sheet: 0.3 above the top edge). 0 = blocked. */
  resistance?: number;
  /** The element that moves (default: the one with the handlers), e.g. the sheet panel when dragging its handle. */
  target?: () => HTMLElement | null;
  onDismiss: () => void;
}

interface Drag {
  id: number;
  start: number;
  t0: number;
  last: number;
  tLast: number;
}

const coord = (e: ReactPointerEvent, axis: 'x' | 'y') => (axis === 'x' ? e.clientX : e.clientY);

/**
 * Touch drag that follows the finger 1:1 (transform written directly, no re-render) and dismisses past a distance or
 * a release velocity; otherwise it snaps back with the drawer easing. Mouse and pen are ignored (buttons close).
 */
export function useSwipe(options: SwipeOptions) {
  const drag = useRef<Drag | null>(null);
  const { axis } = options;
  const moving = (e: ReactPointerEvent<HTMLElement>) => options.target?.() ?? e.currentTarget;
  const move = (el: HTMLElement, d: number) => {
    const offset = d < 0 ? d * (options.resistance ?? 0) : d;
    el.style.translate = axis === 'x' ? `${offset}px 0` : `0 ${offset}px`;
  };
  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'touch') return;
    const p = coord(e, axis);
    drag.current = { id: e.pointerId, start: p, t0: e.timeStamp, last: p, tLast: e.timeStamp };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    moving(e).style.transition = 'none';
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    d.last = coord(e, axis);
    d.tLast = e.timeStamp;
    move(moving(e), d.last - d.start);
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const el = moving(e);
    const delta = d.last - d.start;
    const size = axis === 'x' ? el.offsetWidth : el.offsetHeight;
    const speed = delta / Math.max(1, d.tLast - d.t0);
    el.style.transition = 'translate var(--dur-move) var(--ease-drawer)';
    if (delta > 0 && (delta > size * options.distance || speed > options.velocity)) options.onDismiss();
    else el.style.translate = '';
  };
  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp };
}
