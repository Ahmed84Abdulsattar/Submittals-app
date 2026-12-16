'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateSubcontractorMerge, LogType, UpdatePeriod } from '@innovo/contracts';
import { queryKeys, useApiClient } from '@/shared/api';

/** What the files changed; on a switch the previous answer stays (`isPlaceholderData`: dim it, D55). */
export function useUpdates(projectId: string | null, logType: LogType, period: UpdatePeriod) {
  const client = useApiClient();
  const query = { logType, period };
  return useQuery({
    queryKey: queryKeys.updates(projectId ?? '', query),
    queryFn: () => client.getUpdates(projectId ?? '', query),
    enabled: projectId !== null,
    placeholderData: keepPreviousData,
  });
}

export function useDataChecks(projectId: string | null, logType: LogType) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.dataChecks(projectId ?? '', { logType }),
    queryFn: () => client.getDataChecks(projectId ?? '', { logType }),
    enabled: projectId !== null,
    placeholderData: keepPreviousData,
  });
}

/** A merged name changes figures and lists everywhere: everything on screen is asked again. */
export function useCountAsOne() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateSubcontractorMerge) => client.mergeSubcontractors(input),
    onSuccess: () => queryClient.invalidateQueries(),
  });
}
