'use client';

import { useCallback, useLayoutEffect, useRef } from 'react';

/**
 * A callback that keeps its identity while always calling the newest `fn`. Memoised table rows and columns take it:
 * a new handler on every render (opening a row changes the page's state) would draw every row of the page again.
 */
export function useStableHandler<A extends unknown[]>(fn: (...args: A) => void): (...args: A) => void {
  const latest = useRef(fn);
  useLayoutEffect(() => {
    latest.current = fn;
  });
  return useCallback((...args: A) => latest.current(...args), []);
}
