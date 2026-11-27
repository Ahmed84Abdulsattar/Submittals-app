'use client';

import type {
  Correction,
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
import { queryKeys, useApiClient, useInvalidateProject } from '@/shared/api';

/** The audit trail of one row, newest first, including resolved and withdrawn corrections. */
export function useRowCorrections(projectId: string, submittalId: string): UseQueryResult<CorrectionPage> {
  const api = useApiClient();
  return useQuery({
    queryKey: queryKeys.rowCorrections(projectId, submittalId),
    queryFn: () => api.listRowCorrections(projectId, submittalId),
  });
}

/** Corrections in conflict after a sync: the Technical Manager's review list. `enabled` is false without the permission. */
export function useCorrectionConflicts(projectId: string, enabled: boolean, pageSize = 100): UseQueryResult<CorrectionPage> {
  const api = useApiClient();
  const query = { status: ['CONFLICT' as const], pageSize };
  return useQuery({
    queryKey: queryKeys.corrections(projectId, query),
    queryFn: () => api.listCorrections(projectId, query),
    enabled,
  });
}

/** A correction changes effective values, KPIs and the conflict list, so the whole project is refreshed after each write. */
export function useCreateCorrection(
  projectId: string,
  submittalId: string,
): UseMutationResult<Correction, Error, CreateCorrection> {
  const api = useApiClient();
  const refresh = useInvalidateProject(projectId);
  return useMutation({
    mutationFn: (input) => api.createCorrection(projectId, submittalId, input),
    onSuccess: refresh,
  });
}

export function useWithdrawCorrection(
  projectId: string,
): UseMutationResult<Correction, Error, { correctionId: string; input: WithdrawCorrection }> {
  const api = useApiClient();
  const refresh = useInvalidateProject(projectId);
  return useMutation({
    mutationFn: ({ correctionId, input }) => api.withdrawCorrection(projectId, correctionId, input),
    onSuccess: refresh,
  });
}

export function useResolveCorrection(
  projectId: string,
): UseMutationResult<Correction, Error, { correctionId: string; input: ResolveCorrection }> {
  const api = useApiClient();
  const refresh = useInvalidateProject(projectId);
  return useMutation({
    mutationFn: ({ correctionId, input }) => api.resolveCorrection(projectId, correctionId, input),
    onSuccess: refresh,
  });
}
