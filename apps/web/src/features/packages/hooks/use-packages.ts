'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { LogType } from '@innovo/contracts';
import { queryKeys, useApiClient } from '@/shared/api';

/** The packages of one project and one log; on a switch the previous ones stay (`isPlaceholderData`: dim them, D55). */
export function usePackages(projectId: string | null, logType: LogType) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.packages(projectId ?? '', logType),
    queryFn: () => client.getPackages(projectId ?? '', logType),
    enabled: projectId !== null,
    placeholderData: keepPreviousData,
  });
}
