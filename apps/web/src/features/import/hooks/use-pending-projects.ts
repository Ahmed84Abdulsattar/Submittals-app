'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys, useApiClient } from '@/shared/api';

/** Projects created from an unknown Project Code: admins only (docs/05 section 10.7). */
export function usePendingProjects(enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.projects(),
    queryFn: () => client.listProjects(),
    enabled,
    select: (list) => list.items.filter((p) => p.status === 'PENDING'),
  });
}

export function useUsers(enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.users(),
    queryFn: () => client.listUsers(),
    enabled,
    select: (list) => list.items.filter((u) => u.status === 'ACTIVE'),
  });
}

interface ApproveVariables {
  projectId: string;
  userIds: string[];
}

export function useApproveProject() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ projectId, userIds }: ApproveVariables) =>
      client.approveProject(projectId, { userIds }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.projects() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.portfolioAll() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.me() }),
      ]);
    },
  });
}

/** Replaces who can see a project (PUT /projects/{id}/members). */
export function useSetProjectMembers() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ projectId, userIds }: ApproveVariables) => client.setProjectMembers(projectId, { userIds }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.projects() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.me() }),
      ]);
    },
  });
}
