'use client';

import { keepPreviousData, useMutation, useQuery, type UseMutationResult } from '@tanstack/react-query';
import {
  LOG_TYPES,
  type KpiSummary,
  type LogType,
  type MonthEndSnapshot,
  type MonthStatus,
  type SnapshotExportFormat,
  type SnapshotVersion,
} from '@innovo/contracts';
import { queryKeys, useApiClient, useInvalidateProject } from '@/shared/api';
import { downloadBlob, exportFileName } from '../lib/download';

export interface Loaded<T> {
  data: T | undefined;
  isLoading: boolean;
  error: Error | null;
  retry: () => void;
  /** D55: the previous project's (or log's) answer is on screen while the new one loads: dim it. */
  refreshing?: boolean;
}

/** Closed months, ended months not yet closed and the current month (LIVE), newest first; the previous list stays while the next loads. */
export function useMonths(projectId: string | null, logType: LogType): Loaded<MonthStatus[]> {
  const client = useApiClient();
  const query = useQuery({
    queryKey: queryKeys.months(projectId ?? '', logType),
    queryFn: () => client.listMonths(projectId ?? '', logType),
    enabled: projectId !== null,
    select: (list) => [...list.items].sort((a, b) => b.month.localeCompare(a.month)),
    placeholderData: keepPreviousData,
  });
  return {
    data: query.data,
    isLoading: projectId !== null && query.isPending,
    refreshing: query.isPlaceholderData,
    error: query.error,
    retry: () => void query.refetch(),
  };
}

/** A frozen month-end report (the newest version unless `version` is given). Only asked for closed months. */
export function useSnapshot(
  projectId: string | null,
  month: string | null,
  logType: LogType,
  version?: number,
): Loaded<MonthEndSnapshot> {
  const client = useApiClient();
  const query = useQuery({
    queryKey: queryKeys.snapshot(projectId ?? '', month ?? '', { logType, ...(version ? { version } : {}) }),
    queryFn: () => client.getSnapshot(projectId ?? '', month ?? '', { logType, ...(version ? { version } : {}) }),
    enabled: projectId !== null && month !== null,
    // D55: on a project, log or version switch the previous report stays (dimmed) until the next one is in.
    placeholderData: keepPreviousData,
  });
  return {
    data: query.data,
    isLoading: projectId !== null && month !== null && query.isPending,
    refreshing: query.isPlaceholderData,
    error: query.error,
    retry: () => void query.refetch(),
  };
}

/** Every version of a closed month, newest first (the audit trail). */
export function useSnapshotVersions(
  projectId: string | null,
  month: string | null,
  logType: LogType,
): Loaded<SnapshotVersion[]> {
  const client = useApiClient();
  const query = useQuery({
    queryKey: queryKeys.snapshotVersions(projectId ?? '', month ?? '', logType),
    queryFn: () => client.listSnapshotVersions(projectId ?? '', month ?? '', logType),
    enabled: projectId !== null && month !== null,
    select: (list) => [...list.items].sort((a, b) => b.version - a.version),
  });
  return {
    data: query.data,
    isLoading: projectId !== null && month !== null && query.isPending,
    error: query.error,
    retry: () => void query.refetch(),
  };
}

/**
 * The live figures of the current month, from the same KPI endpoint as the dashboards (the same cache entry as the project
 * dashboard on that log). On a project or log switch the previous figures stay (`refreshing`) until the new ones arrive.
 */
export function useLiveKpis(projectId: string | null, logType: LogType, enabled: boolean): Loaded<KpiSummary> {
  const client = useApiClient();
  const filters = { logType };
  const query = useQuery({
    queryKey: queryKeys.kpis(projectId ?? '', filters),
    queryFn: () => client.getKpis(projectId ?? '', filters),
    enabled: enabled && projectId !== null,
    placeholderData: keepPreviousData,
  });
  return {
    data: query.data,
    isLoading: enabled && projectId !== null && query.isPending,
    refreshing: query.isPlaceholderData,
    error: query.error,
    retry: () => void query.refetch(),
  };
}

/** Admin: closes an ended month for one log (D40). Everything cached for the project is refreshed afterwards. */
export function useCloseMonth(projectId: string, logType: LogType): UseMutationResult<unknown, Error, string> {
  const client = useApiClient();
  const refresh = useInvalidateProject(projectId);
  return useMutation({
    mutationFn: (month: string) => client.closeMonth(projectId, month, { logType }),
    onSuccess: refresh,
  });
}

export interface RecloseInput {
  month: string;
  logType: LogType;
  reason: string;
}

/** Admin: a new version of a closed month; the reason is part of the version history. */
export function useRecloseMonth(projectId: string): UseMutationResult<unknown, Error, RecloseInput> {
  const client = useApiClient();
  const refresh = useInvalidateProject(projectId);
  return useMutation({
    mutationFn: ({ month, logType, reason }: RecloseInput) => client.recloseMonth(projectId, month, { logType, reason }),
    onSuccess: refresh,
  });
}

export interface ExportInput {
  month: string;
  logType: LogType;
  format: SnapshotExportFormat;
}

/** Downloads the closed month as an Excel or PDF file in Innovo branding (built by the API). */
export function useExportMonth(projectId: string, projectCode: string): UseMutationResult<string, Error, ExportInput> {
  const client = useApiClient();
  return useMutation({
    mutationFn: async ({ month, logType, format }: ExportInput) => {
      const blob = await client.exportSnapshot(projectId, month, format, logType);
      const file = exportFileName(projectCode, month, logType, format);
      downloadBlob(blob, file);
      return file;
    },
  });
}

interface AvailableLogs {
  /** Undefined until the first project's settings are in. */
  logTypes: LogType[] | undefined;
  /** False while `logTypes` are still the previous project's (D55: the Log switch keeps its options during a switch). */
  current: boolean;
}

/** The logs the project has data for (an uploaded or synced source file); every log when it has no file yet. */
export function useAvailableLogTypes(projectId: string | null): AvailableLogs {
  const client = useApiClient();
  const query = useQuery({
    queryKey: queryKeys.project(projectId ?? ''),
    queryFn: () => client.getProject(projectId ?? ''),
    enabled: projectId !== null,
    placeholderData: keepPreviousData,
  });
  if (!query.data) return { logTypes: undefined, current: false };
  const have = LOG_TYPES.filter((t) => query.data.sourceFiles[t] !== null);
  return { logTypes: have.length > 0 ? have : [...LOG_TYPES], current: !query.isPlaceholderData };
}

/**
 * The log on screen: the picked one if the project has it, else the first it has. "ready" is false until that is known
 * for this project (the months are asked for then); meanwhile the previous project's logs stay offered.
 */
export function useEffectiveLogType(projectId: string | null, picked: LogType): { logType: LogType; logTypes: readonly LogType[]; ready: boolean } {
  const { logTypes: available, current } = useAvailableLogTypes(projectId);
  const logType = available?.includes(picked) ? picked : (available?.[0] ?? picked);
  return { logType, logTypes: available ?? [logType], ready: projectId === null || (available !== undefined && current) };
}

export interface ProgressMonths {
  logType: LogType;
  logTypes: readonly LogType[];
  months: Loaded<MonthStatus[]>;
  /** Nothing to show yet (first load): the skeleton. */
  loading: boolean;
  /** D55: a project or log switch keeps the previous months and figures on screen, dimmed, until the new ones are in. */
  refreshing: boolean;
}

/**
 * The months of the project on its effective log (a log the project really has: a Material-only project would otherwise
 * show an empty Shop drawings log), with the live figures (the 12-month chart, the current month) asked
 * for together with the months instead of after them (D55: one round trip less on a project switch).
 */
export function useProgressMonths(projectId: string | null, picked: LogType): ProgressMonths {
  const { logType, logTypes, ready } = useEffectiveLogType(projectId, picked);
  const months = useMonths(ready ? projectId : null, logType);
  const live = useLiveKpis(ready ? projectId : null, logType, true);
  return {
    logType,
    logTypes,
    months,
    loading: months.data === undefined && (!ready || months.isLoading),
    refreshing: !ready || months.refreshing === true || live.refreshing === true,
  };
}
