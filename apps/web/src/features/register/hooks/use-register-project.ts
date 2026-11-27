'use client';

import type { Project } from '@innovo/contracts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { queryKeys, useApiClient } from '@/shared/api';
import { useProjectChoice } from '@/shared/filters';

export interface RegisterProject {
  project: Project | undefined;
  isLoading: boolean;
  error: Error | null;
  retry: () => void;
}

/**
 * The project the register shows, read from the `?project=` search param on every render (via useSearchParams), so a
 * project change in the URL is followed at once and the rows query key always carries the project that is on screen.
 */
export function useRegisterProject(): RegisterProject {
  const client = useApiClient();
  const choice = useProjectChoice();
  const id = choice.projectId;
  const detail = useQuery({
    queryKey: queryKeys.project(id ?? ''),
    queryFn: () => client.getProject(id ?? ''),
    enabled: id !== null,
    // The previous project stays on screen while the next loads, so the filters do not vanish under the user.
    placeholderData: keepPreviousData,
  });
  const refetchDetail = detail.refetch;
  return {
    project: detail.data,
    isLoading: choice.isLoading || (id !== null && detail.isPending),
    error: choice.error ?? detail.error,
    retry: () => {
      choice.retry();
      void refetchDetail();
    },
  };
}
