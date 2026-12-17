'use client';

import { useQuery } from '@tanstack/react-query';
import type { FilterOptions, LogType } from '@innovo/contracts';
import { queryKeys, useApiClient } from '../api';

/**
 * The distinct values present in one log, for the filter lists: of the one project given, or (several given) of every
 * active project in a single request. Undefined until the projects are known and the lists have loaded.
 */
export function useFilterOptions(projectIds: readonly string[], logType: LogType): FilterOptions | undefined {
  const client = useApiClient();
  const [first, ...more] = projectIds;
  const one = more.length === 0 ? first : undefined;
  const { data } = useQuery({
    queryKey: one === undefined ? queryKeys.portfolioFilterOptions(logType) : queryKeys.filterOptions(one, logType),
    queryFn: () => (one === undefined ? client.getPortfolioFilterOptions(logType) : client.getFilterOptions(one, logType)),
    enabled: first !== undefined,
  });
  return data;
}
