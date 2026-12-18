import { useEffect, useRef } from 'react';

interface Paging {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
}

/**
 * A page past the end (the list got shorter, an old link) has no rows and no way back: asks for the last page there is,
 * once. True while that page is on its way. Rows of another answer still on screen mean nothing is known yet.
 */
export function useLastPage(paging: Paging | undefined, rowsShown: number, loading = false): boolean {
  const last = paging === undefined ? 0 : Math.ceil(paging.total / paging.pageSize);
  const gone = !loading && rowsShown === 0 && last > 0 && paging !== undefined && paging.page > last;
  const goTo = useRef(paging?.onPageChange);
  useEffect(() => {
    goTo.current = paging?.onPageChange;
  });
  useEffect(() => {
    if (gone) goTo.current?.(last);
  }, [gone, last]);
  return gone;
}
