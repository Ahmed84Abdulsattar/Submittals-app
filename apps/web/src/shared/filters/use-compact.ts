import { useSyncExternalStore } from 'react';

const QUERY = '(max-width: 639px)';

function subscribe(onChange: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => undefined;
  const media = window.matchMedia(QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

const snapshot = (): boolean => typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches;

/** True on phones (below 640 px): the filter bar then keeps only Project in the row (v2 direction 8.3). */
export function useCompactFilters(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
