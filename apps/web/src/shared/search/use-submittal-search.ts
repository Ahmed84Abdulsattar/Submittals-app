'use client';

import { useQueries, type UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';
import type { PortfolioSubmittalQuery, Submittal, SubmittalPage } from '@innovo/contracts';
import { queryKeys, useApiClient } from '../api';

/** One list per query, taken in turns (first of each, then second of each…) so every list shows its best matches. */
export function interleave<T>(lists: readonly (readonly T[])[]): T[] {
  const longest = Math.max(0, ...lists.map((l) => l.length));
  return Array.from({ length: longest }, (_, i) => lists.flatMap((l) => (i < l.length ? [l[i] as T] : []))).flat();
}

export interface SubmittalSearch {
  /** The matches of every query, interleaved; the previous matches while a new search is on its way. */
  items: Submittal[];
  /** No answer yet for at least one query, and nothing to show from before either. */
  isPending: boolean;
  /** At least one query is being read (also a refresh behind the matches on show). */
  fetching: boolean;
  isError: boolean;
}

/** Stable (module level), so TanStack Query keeps the combined result while the queries do not change. */
const combine = (results: UseQueryResult<SubmittalPage>[]): SubmittalSearch => ({
  items: interleave(results.map((r) => r.data?.items ?? [])),
  isPending: results.some((r) => r.isPending),
  fetching: results.some((r) => r.isFetching),
  isError: results.some((r) => r.isError),
});

/**
 * Submittals found by the portfolio list (`q`, projects, status), one request per query. Every search of the app uses
 * this hook and the same query keys, so the palette and the issue form share their answers.
 */
export function useSubmittalSearch(searches: readonly PortfolioSubmittalQuery[] | null, enabled = true): SubmittalSearch {
  const client = useApiClient();
  const result = useQueries({
    queries: (searches ?? []).map((query) => ({
      queryKey: queryKeys.portfolioSubmittals(query),
      queryFn: () => client.listPortfolioSubmittals(query),
      enabled,
    })),
    combine,
  });
  // A new text is a new query (useQueries keeps no previous data): the last answered matches stay on show meanwhile.
  const [shown, setShown] = useState<Submittal[]>([]);
  if (!result.isPending && result.items !== shown) setShown(result.items);
  return result.isPending ? { ...result, items: shown, isPending: shown.length === 0 } : result;
}
