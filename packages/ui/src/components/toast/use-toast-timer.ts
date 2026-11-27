import { useEffect, useRef, useState } from 'react';

/**
 * A pausable timeout: `paused` (hover, focus, hidden tab) freezes the remaining time instead of restarting it.
 * duration 0 never fires; `onDone` runs once.
 */
export function useToastTimer(duration: number, paused: boolean, onDone: () => void): void {
  const remaining = useRef(duration);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  useEffect(() => {
    if (paused || duration === 0) return undefined;
    const startedAt = Date.now();
    const timer = setTimeout(() => done.current(), remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt));
    };
  }, [paused, duration]);
}

/** True while the document is hidden: toast timers pause on a hidden tab. */
export function useDocumentHidden(): boolean {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const update = () => setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  return hidden;
}
