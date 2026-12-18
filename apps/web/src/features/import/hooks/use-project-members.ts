'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys, useApiClient } from '@/shared/api';

interface MembersVariables {
  projectId: string;
  userIds: string[];
}

/** Replaces who can see a project (PUT /projects/{id}/members). */
export function useSetProjectMembers() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ projectId, userIds }: MembersVariables) => client.setProjectMembers(projectId, { userIds }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.projects() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.me() }),
      ]);
    },
  });
}
