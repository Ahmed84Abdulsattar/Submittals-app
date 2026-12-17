'use client';

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateSubcontractorMerge, DataChecksQuery, PortfolioUpdatesQuery, UpdatesQuery } from '@innovo/contracts';
import { queryKeys, useApiClient, useSingleMutation } from '@/shared/api';

/** What the files changed; on a switch the previous answer stays (`isPlaceholderData`: dim it, D55). */
export function useUpdates(projectId: string | null, query: UpdatesQuery) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.updates(projectId ?? '', query),
    queryFn: () => client.getUpdates(projectId ?? '', query),
    enabled: projectId !== null,
    placeholderData: keepPreviousData,
  });
}

/** The same in numbers for every project; asked only while no project is chosen. */
export function usePortfolioUpdates(query: PortfolioUpdatesQuery, enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.portfolioUpdates(query),
    queryFn: () => client.getPortfolioUpdates(query),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useDataChecks(projectId: string | null, query: DataChecksQuery) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.dataChecks(projectId ?? '', query),
    queryFn: () => client.getDataChecks(projectId ?? '', query),
    enabled: projectId !== null,
    placeholderData: keepPreviousData,
  });
}

/** A merged name changes figures and lists everywhere: everything on screen is asked again. */
export function useCountAsOne() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useSingleMutation({
    mutationFn: (input: CreateSubcontractorMerge) => client.mergeSubcontractors(input),
    onSuccess: () => queryClient.invalidateQueries(),
  });
}
