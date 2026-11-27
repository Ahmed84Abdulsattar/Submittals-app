import { useEffect, useRef, useState } from 'react';

/** ease-out-expo, the v4 curve for numbers (section 14.4.4). */
export const easeOutExpo = (t: number): number => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));

/**
 * Tweens a number from its previous value (or `from` on first paint) to `to` in `duration` ms with rAF. Display only:
 * the last frame is exactly `to`. Disabled: returns `to` at once.
 */
export function useTween(to: number, enabled: boolean, duration: number, from = to): number {
  const [shown, setShown] = useState(() => (enabled ? from : to));
  const latest = useRef(enabled ? from : to);

  useEffect(() => {
    if (!enabled) {
      latest.current = to;
      return undefined;
    }
    const start = latest.current;
    if (start === to) return undefined;
    let frame = 0;
    let t0: number | undefined;
    const tick = (now: number) => {
      t0 ??= now;
      const t = Math.min(1, (now - t0) / duration);
      latest.current = t >= 1 ? to : start + (to - start) * easeOutExpo(t);
      setShown(latest.current);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, enabled, duration]);

  return enabled ? shown : to;
}

/** ease-in-out (--ease-move) for things already on screen. */
export const easeMove = (t: number): number => {
  // cubic-bezier(0.65, 0, 0.35, 1) is close to easeInOutCubic.
  if (t >= 1) return 1;
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
};

/**
 * Tweens every value of an array from the previous render's values to the new ones (missing ones from 0): the donut's
 * start / end angles morph instead of jumping (section 14.4.5). Disabled: the target values at once.
 */
export function useTweenedValues(values: readonly number[], enabled: boolean, duration: number): readonly number[] {
  const key = values.join(',');
  const [shown, setShown] = useState<readonly number[]>(values);
  const latest = useRef<readonly number[]>(values);
  useEffect(() => {
    const target = key ? key.split(',').map(Number) : [];
    const from = latest.current;
    if (!enabled || from.join(',') === key) {
      latest.current = target;
      return undefined;
    }
    let frame = 0;
    let t0: number | undefined;
    const tick = (now: number) => {
      t0 ??= now;
      const t = Math.min(1, (now - t0) / duration);
      latest.current = target.map((v, i) => (from[i] ?? 0) + (v - (from[i] ?? 0)) * easeMove(t));
      setShown(latest.current);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [key, enabled, duration]);
  return enabled ? shown : values;
}
