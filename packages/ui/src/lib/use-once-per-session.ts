import { useState } from 'react';
import { canAnimate } from './motion';

/**
 * True exactly once per browser session for `key` (sessionStorage), and only when motion is allowed. Used for the
 * hero light sweep: it plays on the first dashboard visit of a session, never loops and never replays on filter
 * changes. The decision is made in the first render and kept, so a re-render does not cancel a running sweep.
 * Without sessionStorage (private mode, tests) it plays once per mount. `enabled = false` neither plays nor uses up the
 * session's play (a preview of the same banner).
 */
export function useOncePerSession(key: string, enabled = true): boolean {
  const [play] = useState(() => {
    if (!enabled || !canAnimate()) return false;
    try {
      if (window.sessionStorage.getItem(key)) return false;
      window.sessionStorage.setItem(key, '1');
    } catch {
      // Storage unavailable: play once for this mount.
    }
    return true;
  });
  return play;
}
