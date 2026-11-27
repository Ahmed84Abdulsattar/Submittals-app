'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FileSummary } from '@innovo/contracts';
import { queryKeys, useApiClient } from '@/shared/api';

/** The Import hub: waiting syncs, rows to review and the last five files (GET /imports/attention). */
export function useImportAttention(enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.importAttention(),
    queryFn: () => client.getImportAttention(),
    enabled,
  });
}

/** D62: ended months an admin has not closed yet, over every ACTIVE project (instead of the reminder e-mail). */
export function useMonthsAwaitingClose(enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.monthsAwaitingClose(),
    queryFn: () => client.listMonthsAwaitingClose(),
    enabled,
  });
}

interface Decision {
  file: FileSummary;
  kind: 'confirm' | 'reject';
}

/** Confirm or refuse a waiting file through its waiting run (existing routes). */
export function useDecideWaitingFile() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ file, kind }: Decision) => {
      if (!file.waitingRunId) throw new Error('The file has no run to decide.');
      const decide = kind === 'confirm' ? client.confirmSyncRun : client.rejectSyncRun;
      return decide.call(client, file.project.id, file.waitingRunId);
    },
    onSettled: () => queryClient.invalidateQueries(),
  });
}
