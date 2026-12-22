'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import type { UpdateProject } from '@innovo/contracts';
import { queryKeys, useApiClient } from '@/shared/api';

export function useAdminProjects({ enabled = true }: { enabled?: boolean } = {}) {
  const client = useApiClient();
  return useQuery({ queryKey: queryKeys.adminProjects(), queryFn: () => client.listAdminProjects(), enabled });
}

export function useProject(projectId: string | null) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.project(projectId ?? ''),
    queryFn: () => client.getProject(projectId ?? ''),
    enabled: projectId !== null,
  });
}

/**
 * A project change (name, status, target, members) shows in the project lists (also the admin list), the project's own
 * answers, the portfolio and the signed-in user's projects. Refreshed in the background: the card shows its toast when
 * the save has answered.
 */
function useRefresh(projectId: string) {
  const queryClient = useQueryClient();
  return useCallback(() => {
    for (const queryKey of [queryKeys.projects(), [projectId], queryKeys.portfolioAll(), queryKeys.me()])
      void queryClient.invalidateQueries({ queryKey });
  }, [queryClient, projectId]);
}

export function useUpdateProject(projectId: string) {
  const client = useApiClient();
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: (input: UpdateProject) => client.updateProject(projectId, input),
    onSettled: refresh,
  });
}

export function useSetMembers(projectId: string) {
  const client = useApiClient();
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: (userIds: string[]) => client.setProjectMembers(projectId, { userIds }),
    onSettled: refresh,
  });
}
