'use client';

import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { queryKeys } from './query-keys';

/**
 * Marks the keys stale and lets the screens on show read them again, without waiting for it. A mutation that returned
 * this promise from `onSuccess` / `onSettled` kept its button spinning and its dialog open until every query on screen had
 * been read again; the screens dim data that is being refreshed, so the answer of the write is enough to go on.
 */
function refreshInBackground(queryClient: QueryClient, keys: readonly (readonly unknown[])[]): void {
  for (const queryKey of keys) void queryClient.invalidateQueries({ queryKey });
}

/**
 * After a sync, an upload, a correction, a month close or a reset every cached answer of the project is stale
 * (KPIs, register, months...). Every project key starts with the project id, so one prefix covers them; the project
 * lists and the portfolio carry the project's figures too. The refetch runs in the background.
 */
export function useInvalidateProject(projectId: string): () => void {
  const queryClient = useQueryClient();
  return useCallback(
    () => refreshInBackground(queryClient, [[projectId], queryKeys.projects(), queryKeys.portfolioAll()]),
    [queryClient, projectId],
  );
}

/** The session's own answers: who is signed in, the app settings and the API health do not change with project data. */
const SESSION_KEYS = new Set<unknown>([queryKeys.me()[0], queryKeys.appConfig()[0], queryKeys.health()[0]]);

/**
 * For writes whose effect reaches every project and list (an import, a file action, a review decision, a merged
 * subcontractor name): every data query is stale, the session's own answers are not. The refetch runs in the background.
 */
export function useInvalidateAllData(): () => void {
  const queryClient = useQueryClient();
  return useCallback(() => {
    void queryClient.invalidateQueries({ predicate: (query) => !SESSION_KEYS.has(query.queryKey[0]) });
  }, [queryClient]);
}
