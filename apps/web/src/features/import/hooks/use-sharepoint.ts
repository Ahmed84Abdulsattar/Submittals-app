'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys, useApiClient, useInvalidateProject, useSingleMutation } from '@/shared/api';
import { useAppConfig } from '@/shared/session';

const STATUS_KEY = queryKeys.sharepointStatus();
const WAIT_MS = 3000;

/** The SharePoint connection. While a sign-in is pending it polls until the admin has finished in the browser. */
export function useSharePointStatus() {
  const client = useApiClient();
  return useQuery({
    queryKey: STATUS_KEY,
    queryFn: () => client.getSharePointStatus(),
    refetchInterval: (query) => (query.state.data?.signIn.state === 'PENDING' ? WAIT_MS : false),
  });
}

/** Whether the logs arrive from SharePoint, for who may not read the connection itself; false until it is known. */
export function useFilesFromSharePoint(enabled: boolean): boolean {
  const config = useAppConfig(enabled);
  return config.data?.sharepointConfigured ?? false;
}

/**
 * Starts the device-code flow (delegated mode); the status then reports PENDING with the challenge. Once per click: a
 * second start would hand out a second code and make the first one shown useless.
 */
export function useStartSignIn() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useSingleMutation({
    mutationFn: () => client.startSharePointSignIn(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: STATUS_KEY }),
  });
}

/** "Check now": queues a poll (202) once per click, then refreshes the status and the project's sync data in the background. */
export function usePollNow(projectId: string | null) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const invalidateProject = useInvalidateProject(projectId ?? '');
  return useSingleMutation({
    mutationFn: () => client.pollSharePoint(),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: STATUS_KEY });
      if (projectId) invalidateProject();
    },
  });
}
