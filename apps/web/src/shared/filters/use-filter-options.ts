'use client';

import { useQueries } from '@tanstack/react-query';
import type { FilterOptions, LogType } from '@innovo/contracts';
import { queryKeys, useApiClient } from '../api';

const unique = (lists: readonly (readonly string[])[]): string[] =>
  [...new Set(lists.flat())].sort((a, b) => a.localeCompare(b));

function merge(all: readonly FilterOptions[]): FilterOptions {
  return {
    subcontractors: unique(all.map((o) => o.subcontractors)),
    location1: unique(all.map((o) => o.location1)),
    location2: unique(all.map((o) => o.location2)),
    location3: unique(all.map((o) => o.location3)),
    categories: unique(all.map((o) => o.categories)),
    groups: unique(all.map((o) => o.groups)),
    disciplines: unique(all.map((o) => o.disciplines)),
  };
}

/** The distinct values present in one log of the given projects (merged for a portfolio), for the filter lists. */
export function useFilterOptions(projectIds: readonly string[], logType: LogType): FilterOptions | undefined {
  const client = useApiClient();
  const results = useQueries({
    queries: projectIds.map((id) => ({
      queryKey: queryKeys.filterOptions(id, logType),
      queryFn: () => client.getFilterOptions(id, logType),
    })),
  });
  const loaded = results.flatMap((r) => (r.data ? [r.data] : []));
  if (projectIds.length === 0 || loaded.length === 0) return undefined;
  return merge(loaded);
}
