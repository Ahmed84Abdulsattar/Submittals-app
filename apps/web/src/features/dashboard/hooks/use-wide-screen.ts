'use client';

import { useSyncExternalStore } from 'react';

const QUERY = '(min-width: 1280px)';

function subscribe(onChange: () => void): () => void {
  const list = window.matchMedia?.(QUERY);
  if (!list) return () => undefined;
  list.addEventListener('change', onChange);
  return () => list.removeEventListener('change', onChange);
}

/** True at the desktop breakpoint (1280 px, where the dashboard grid has 12 columns). False on the server and in jsdom. */
export function useWideScreen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia?.(QUERY).matches ?? false,
    () => false,
  );
}
