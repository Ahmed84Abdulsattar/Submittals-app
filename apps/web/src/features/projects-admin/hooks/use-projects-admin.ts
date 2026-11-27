'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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

export function useUsers() {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.users(),
    queryFn: () => client.listUsers(),
    select: (list) => list.items.filter((u) => u.status === 'ACTIVE' && u.role !== 'ADMIN'),
  });
}

/** Any project change touches lists, dashboards and the session's project list: refresh everything. */
function useRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries();
}

export function useUpdateProject(projectId: string) {
  const client = useApiClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (input: UpdateProject) => client.updateProject(projectId, input),
    onSettled: refresh,
  });
}

export function useApproveProject(projectId: string) {
  const client = useApiClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (userIds: string[]) => client.approveProject(projectId, { userIds }),
    onSettled: refresh,
  });
}

export function useSetMembers(projectId: string) {
  const client = useApiClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (userIds: string[]) => client.setProjectMembers(projectId, { userIds }),
    onSettled: refresh,
  });
}
