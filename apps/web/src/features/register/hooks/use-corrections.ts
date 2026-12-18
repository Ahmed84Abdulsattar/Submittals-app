'use client';

import type {
  Correction,
  CorrectionFilters,
  CorrectionListQuery,
  CorrectionPage,
  CreateCorrection,
  ResolveCorrection,
  WithdrawCorrection,
} from '@innovo/contracts';
import {
  useMutation,
  useQuery,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { queryKeys, useApiClient, useInvalidateProject, useSingleMutation } from '@/shared/api';
import { downloadBlob } from '@/shared/download';

/** The audit trail of one row, newest first, including resolved and withdrawn corrections. */
export function useRowCorrections(projectId: string, submittalId: string): UseQueryResult<CorrectionPage> {
  const api = useApiClient();
  return useQuery({
    queryKey: queryKeys.rowCorrections(projectId, submittalId),
    queryFn: () => api.listRowCorrections(projectId, submittalId),
  });
}

/** Corrections of one project, or of every visible active project (`null`, All projects), newest first. */
export function useCorrectionList(projectId: string | null, query: CorrectionListQuery, enabled = true): UseQueryResult<CorrectionPage> {
  const api = useApiClient();
  return useQuery({
    queryKey: projectId === null ? queryKeys.portfolioCorrections(query) : queryKeys.corrections(projectId, query),
    queryFn: () => (projectId === null ? api.listPortfolioCorrections(query) : api.listCorrections(projectId, query)),
    enabled,
    // The next page replaces the rows when it is there; another project or list never shows the previous one's rows.
    placeholderData: (previous, last) => (last !== undefined && sameList(last.queryKey, projectId, query) ? previous : undefined),
  });
}

/** Whether a cached list differs from the wanted one by its page only. */
function sameList(key: readonly unknown[], projectId: string | null, query: CorrectionListQuery): boolean {
  const last = key[2] as CorrectionListQuery | undefined;
  return key[0] === (projectId ?? 'portfolio') && String(last?.status) === String(query.status);
}

/** The .xlsx of the list in view (every match, not the page). */
export function useCorrectionsExport(projectId: string | null): UseMutationResult<void, Error, CorrectionFilters> {
  const api = useApiClient();
  return useMutation({
    mutationFn: async (filters) => {
      const blob = projectId === null ? await api.exportPortfolioCorrections(filters) : await api.exportCorrections(projectId, filters);
      downloadBlob(blob, `corrections-${new Date().toISOString().slice(0, 10)}.xlsx`);
    },
  });
}

/** A correction changes effective values, KPIs and the conflict list, so the whole project is refreshed after each write. */
export function useCreateCorrection(
  projectId: string,
  submittalId: string,
): UseMutationResult<Correction, Error, CreateCorrection> {
  const api = useApiClient();
  const refresh = useInvalidateProject(projectId);
  return useSingleMutation({
    mutationFn: (input) => api.createCorrection(projectId, submittalId, input),
    onSuccess: refresh,
  });
}

export function useWithdrawCorrection(
  projectId: string,
): UseMutationResult<Correction, Error, { correctionId: string; input: WithdrawCorrection }> {
  const api = useApiClient();
  const refresh = useInvalidateProject(projectId);
  return useSingleMutation({
    mutationFn: ({ correctionId, input }) => api.withdrawCorrection(projectId, correctionId, input),
    onSuccess: refresh,
  });
}

export function useResolveCorrection(
  projectId: string,
): UseMutationResult<Correction, Error, { correctionId: string; input: ResolveCorrection }> {
  const api = useApiClient();
  const refresh = useInvalidateProject(projectId);
  return useSingleMutation({
    mutationFn: ({ correctionId, input }) => api.resolveCorrection(projectId, correctionId, input),
    onSuccess: refresh,
  });
}
