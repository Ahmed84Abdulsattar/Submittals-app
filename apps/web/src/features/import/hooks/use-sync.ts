'use client';

import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import type { SkippedRowListQuery, SyncRun, SyncRunListQuery, TriggerSync } from '@innovo/contracts';
import { queryKeys, useApiClient, useInvalidateProject } from '@/shared/api';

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

export function useSyncRuns(projectId: string, query: SyncRunListQuery) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.syncRuns(projectId, query),
    queryFn: () => client.listSyncRuns(projectId, query),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (q.state.data?.items.some(isActive) ? POLL_MS : false),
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

export function useRowWarnings(projectId: string, runId: string, pageSize: number) {
  const client = useApiClient();
  const query = { syncRunId: runId, pageSize };
  return useQuery({
    queryKey: queryKeys.rowWarnings(projectId, query),
    queryFn: () => client.listRowWarnings(projectId, query),
  });
}

export function useSkippedRows(projectId: string, runId: string, query: SkippedRowListQuery) {
  const client = useApiClient();
  return useQuery({
    queryKey: [...queryKeys.skippedRows(projectId, runId), query],
    queryFn: () => client.listSkippedRows(projectId, runId, query),
    placeholderData: keepPreviousData,
  });
}

/** Re-reads the SharePoint file(s); a confirmed or rejected run changes the data, so everything is refreshed. */
export function useTriggerSync(projectId: string) {
  const client = useApiClient();
  const invalidate = useInvalidateProject(projectId);
  return useMutation({
    mutationFn: (input?: TriggerSync) => client.triggerSync(projectId, input),
    onSettled: invalidate,
  });
}

export function useDecideRun(projectId: string) {
  const client = useApiClient();
  const invalidate = useInvalidateProject(projectId);
  const confirm = useMutation({
    mutationFn: (runId: string) => client.confirmSyncRun(projectId, runId),
    onSettled: invalidate,
  });
  const reject = useMutation({
    mutationFn: (runId: string) => client.rejectSyncRun(projectId, runId),
    onSettled: invalidate,
  });
  return { confirm, reject };
}
