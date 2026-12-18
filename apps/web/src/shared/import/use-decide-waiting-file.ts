'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useApiClient } from '../api';
import type { DecisionKind } from './waiting-decision';

interface Decision {
  /** The run that waits; null when the file has none (then there is nothing to send). */
  runId: string | null | undefined;
  kind: DecisionKind;
}

/** Confirm or refuse a waiting file through its waiting run. The data changes everywhere, so everything is read again. */
export function useDecideWaitingFile(projectId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ runId, kind }: Decision) => {
      if (!runId) throw new Error('The file has no run to decide.');
      return kind === 'confirm' ? client.confirmSyncRun(projectId, runId) : client.rejectSyncRun(projectId, runId);
    },
    onSettled: () => queryClient.invalidateQueries(),
  });
}
