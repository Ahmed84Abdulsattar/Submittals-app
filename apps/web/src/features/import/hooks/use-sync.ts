'use client';

import { useQuery } from '@tanstack/react-query';
import type { SyncRun } from '@innovo/contracts';
import { queryKeys, useApiClient } from '@/shared/api';

const POLL_MS = 1500;

/** A run that is still working: its answer changes, so the screen polls it (202 + polling, ADR-0008). */
export const isActive = (run: SyncRun | undefined): boolean => run?.status === 'RUNNING';

export function useSourceFiles(projectId: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.sourceFiles(projectId),
    queryFn: () => client.listSourceFiles(projectId),
  });
}

/** One run, polled while it is RUNNING. `runId` null = nothing selected. */
export function useSyncRun(projectId: string, runId: string | null) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.syncRun(projectId, runId ?? ''),
    queryFn: () => client.getSyncRun(projectId, runId ?? ''),
    enabled: runId !== null,
    refetchInterval: (q) => (isActive(q.state.data) ? POLL_MS : false),
  });
}
