'use client';

import { useQuery } from '@tanstack/react-query';
import type { FilterOptions, LogType } from '@innovo/contracts';
import { isServiceBusy, queryKeys, useApiClient } from '../api';

/** Tries after the first failure: SERVICE_BUSY (the register index is rebuilding) gets three, at TanStack's 2, 4 and 8 s. */
const BUSY_RETRIES = 3;
/** Any other failure: the app's default single retry. */
const OTHER_RETRIES = 1;

const retry = (failures: number, error: unknown): boolean => failures < (isServiceBusy(error) ? BUSY_RETRIES : OTHER_RETRIES);

/**
/** The filter lists and whether they are on their way (the selects say "loading", not "nothing to choose"). */
export interface FilterOptionsState {
  /** Undefined until the projects are known and the lists have loaded. */
  data: FilterOptions | undefined;
  /** True only while a request runs for lists not loaded yet (false with no project to ask about). */
  isLoading: boolean;
}

/**
 * The distinct values present in one log, for the filter lists: of the one project given, or (several given) of every
 * active project in a single request. A failure that outlasts the retries is shown by the filter bar
 * (`FilterOptionsNotice`), with its own Retry.
 */
export function useFilterOptions(projectIds: readonly string[], logType: LogType): FilterOptionsState {
  const client = useApiClient();
  const [first, ...more] = projectIds;
  const one = more.length === 0 ? first : undefined;
  const { data, isLoading } = useQuery({
    queryKey: one === undefined ? queryKeys.portfolioFilterOptions(logType) : queryKeys.filterOptions(one, logType),
    queryFn: () => (one === undefined ? client.getPortfolioFilterOptions(logType) : client.getFilterOptions(one, logType)),
    enabled: first !== undefined,
    retry,
  });
  return { data, isLoading };
}
