'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys, useApiClient, useInvalidateProject } from '@/shared/api';

/** Mock mode only: restores the seeded demo data. */
export function useResetDemoData(projectId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const invalidate = useInvalidateProject(projectId);
  return useMutation({
    mutationFn: () => client.resetDemoData(),
    onSuccess: async () => {
      await invalidate();
      await queryClient.invalidateQueries({ queryKey: queryKeys.projects() });
    },
  });
}
