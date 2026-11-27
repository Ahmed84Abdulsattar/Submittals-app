'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApiClient } from '@/shared/api';

/** What deleting the project removes; always fresh, the dialog must state the current numbers. */
export function useDeletePreview(projectId: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: [projectId, 'delete-preview'],
    queryFn: () => client.getProjectDeletePreview(projectId),
    staleTime: 0,
    gcTime: 0,
  });
}

/** Deletes the project for good. Every list, dashboard and the session's project list change: refresh everything. */
export function useDeleteProject(projectId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => client.deleteProject(projectId),
    // Not awaited: the caller leaves the project page at once; its own queries would only answer 404 now.
    onSuccess: () => {
      void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== projectId });
      queryClient.removeQueries({ queryKey: [projectId], type: 'inactive' });
    },
  });
}
