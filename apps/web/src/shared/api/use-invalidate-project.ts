'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { queryKeys } from './query-keys';

/**
 * After a sync, an upload, a correction, a month close or a reset every cached answer of the project is stale
 * (KPIs, register, months...). Every project key starts with the project id, so one prefix covers them; the project
 * lists and the portfolio carry the project's figures too.
 */
export function useInvalidateProject(projectId: string): () => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: [projectId] }),
      queryClient.invalidateQueries({ queryKey: queryKeys.projects() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.portfolioAll() }),
    ]);
  }, [queryClient, projectId]);
}
