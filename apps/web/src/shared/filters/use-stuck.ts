import { useEffect, useRef, useState } from 'react';

/** True once the sentinel placed just above a sticky bar has scrolled out of view (the bar is then "stuck"). */
export function useStuck<T extends HTMLElement>(): { sentinel: React.RefObject<T | null>; stuck: boolean } {
  const sentinel = useRef<T | null>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setStuck(entry ? !entry.isIntersecting : false));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { sentinel, stuck };
}
