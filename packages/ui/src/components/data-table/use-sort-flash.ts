import { useState } from 'react';
import type { SortState } from './types';

export interface SortFlash {
  columnId: string;
  /** Alternates so the CSS animation restarts on every re-sort. */
  parity: 'a' | 'b';
}

interface Track {
  sortKey: string;
  rows: readonly unknown[];
  pending: boolean;
  flash: SortFlash | null;
}

const keyOf = (sort: SortState | null | undefined) => (sort ? `${sort.columnId}:${sort.direction}` : '');

/**
 * Section 14.3 re-rank: after a sort change, the sorted column's cells carry a 6 % tint that fades over 600 ms. The
 * sort is server-side, so the flash waits for the new rows (the first `rows` change after the sort changed).
 */
export function useSortFlash(sort: SortState | null | undefined, rows: readonly unknown[]): SortFlash | null {
  const sortKey = keyOf(sort);
  const [track, setTrack] = useState<Track>({ sortKey, rows, pending: false, flash: null });
  const rowsChanged = track.rows !== rows;
  const next = (): SortFlash | null =>
    sort ? { columnId: sort.columnId, parity: track.flash?.parity === 'a' ? 'b' : 'a' } : null;
  if (track.sortKey !== sortKey) {
    // Client-side sorting delivers the new rows in the same render; server-side sorting delivers them later.
    setTrack(rowsChanged ? { sortKey, rows, pending: false, flash: next() } : { ...track, sortKey, pending: Boolean(sort) });
  } else if (track.pending && rowsChanged) {
    setTrack({ sortKey, rows, pending: false, flash: next() });
  } else if (rowsChanged) {
    setTrack({ ...track, rows, flash: null });
  }
  return track.flash;
}
