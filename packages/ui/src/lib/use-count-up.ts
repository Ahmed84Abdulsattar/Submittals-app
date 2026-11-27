import { useEffect, useRef, useState } from 'react';
import { canAnimate } from './motion';

/** 700 ms, ease-out-expo (docs/design/motion.md). */
const DURATION = 700;
const easeOut = (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));

/**
 * Animates a display number from 0 (or its previous value) to `to`. It only changes how the number is
 * shown: the last frame is exactly `to`, and with reduced motion (or no matchMedia) `to` is returned at
 * once. The start value is chosen in the first render, so the caller must mount it with data in
 * hand (loading tiles render a skeleton first) to avoid a server/client text mismatch.
 */
export function useCountUp(to: number, enabled: boolean): number {
  const [shown, setShown] = useState(() => (canAnimate() ? 0 : to));
  const latest = useRef(shown);

  useEffect(() => {
    if (!enabled || !canAnimate()) return undefined;
    const from = latest.current;
    let frame = 0;
    let start: number | undefined;
    const tick = (now: number) => {
      start ??= now;
      const t = Math.min(1, (now - start) / DURATION);
      latest.current = t >= 1 ? to : from + (to - from) * easeOut(t);
      setShown(latest.current);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, enabled]);

  return enabled && canAnimate() ? shown : to;
}
