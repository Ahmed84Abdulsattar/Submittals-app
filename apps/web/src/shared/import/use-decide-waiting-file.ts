'use client';

import { useApiClient, useInvalidateAllData, useSingleMutation } from '../api';
import type { DecisionKind } from './waiting-decision';

interface Decision {
  /** The run that waits; null when the file has none (then there is nothing to send). */
  runId: string | null | undefined;
  kind: DecisionKind;
}

/**
 * Confirm or refuse a waiting file through its waiting run, once (the run is decided by the first request; a second one
 * is refused). The data changes everywhere, so every data query is read again, in the background.
 */
export function useDecideWaitingFile(projectId: string) {
  const client = useApiClient();
  const refresh = useInvalidateAllData();
  return useSingleMutation({
    mutationFn: async ({ runId, kind }: Decision) => {
      if (!runId) throw new Error('The file has no run to decide.');
      return kind === 'confirm' ? client.confirmSyncRun(projectId, runId) : client.rejectSyncRun(projectId, runId);
    },
    onSettled: refresh,
  });
}
