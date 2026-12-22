'use client';

import { submittalExportFileName, type SubmittalExportQuery, type SubmittalListQuery } from '@innovo/contracts';
import type { UseMutationResult } from '@tanstack/react-query';
import { useApiClient, useSingleMutation } from '@/shared/api';
import { downloadBlob } from '@/shared/download';
import { periodParams, type PeriodChoice } from '../lib/export-period';

/**
 * The export query (ADR-0031): the register's filters and sort; not its paging, and not its day filter (`from` / `to`,
 * refused by the export) because the period is chosen as whole months in the dialog.
 */
export function exportQueryOf(query: SubmittalListQuery, period: PeriodChoice): SubmittalExportQuery {
  const { page, pageSize, from, to, ...filters } = query;
  void [page, pageSize, from, to];
  return { ...filters, ...periodParams(period) };
}

export interface RegisterExportInput {
  projectId: string;
  /** For the file name. */
  projectCode: string;
  /** The register's query in view: its filters apply, its paging and day filter do not. */
  query: SubmittalListQuery;
  period: PeriodChoice;
}

/**
 * Downloads ONE project's log with the current filters and the chosen period, named as the contract says
 * (`i128-SD-all.xlsx`, `i128-SD-2026-01_to_2026-03.xlsx`; product owner, 18 Dec 2026: no All-projects export).
 * One file per click: a double click does not build and download the export twice.
 */
export function useRegisterExport(): UseMutationResult<void, Error, RegisterExportInput> {
  const api = useApiClient();
  return useSingleMutation({
    mutationFn: async ({ projectId, projectCode, query, period }: RegisterExportInput) => {
      const exportQuery = exportQueryOf(query, period);
      const blob = await api.exportSubmittals(projectId, exportQuery);
      downloadBlob(blob, submittalExportFileName(projectCode, query.logType, exportQuery));
    },
  });
}
