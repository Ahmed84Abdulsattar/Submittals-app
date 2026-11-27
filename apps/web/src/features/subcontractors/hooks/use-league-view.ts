'use client';

import { useCallback, useState } from 'react';
import { initialView, type ListView } from '../lib/list-view';

export interface LeagueView {
  view: ListView;
  change: (patch: Partial<ListView>) => void;
  setSearch: (q: string | undefined) => void;
  reset: () => void;
}

/** The league's own view (search, sort, paging): kept on the page so the search can sit in the shared toolbar. */
export function useLeagueView(): LeagueView {
  const [view, setView] = useState<ListView>(initialView);
  const change = useCallback((patch: Partial<ListView>) => setView((v) => ({ ...v, ...patch })), []);
  const setSearch = useCallback((q: string | undefined) => setView((v) => ({ ...v, search: q ?? '', page: 1 })), []);
  const reset = useCallback(() => setView((v) => ({ ...v, search: '', page: 1 })), []);
  return { view, change, setSearch, reset };
}
