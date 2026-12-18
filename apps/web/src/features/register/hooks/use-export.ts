'use client';

import type { SubmittalFilters, SubmittalListQuery } from '@innovo/contracts';
import { useMutation, type UseMutationResult } from '@tanstack/react-query';
import { useApiClient } from '@/shared/api';
import { downloadBlob } from '@/shared/download';
import { exportFileName } from '../lib/export-file-name';

/** The export has no paging: every filter and the sort of the current view are sent, page and page size are not. */
export function filtersOf(query: SubmittalListQuery): SubmittalFilters {
  const { page, pageSize, ...filters } = query;
  void page;
  void pageSize;
  return filters;
}

/** File-name stand-in for the project code when the export holds every visible project. */
export const ALL_PROJECTS_SLUG = 'all-projects';

/** What is exported: one project's log, or every visible project's (All projects, the portfolio export). */
export type ExportScope = { kind: 'project'; projectId: string; projectCode: string } | { kind: 'all' };

/**
 * Downloads the register's log (with the current filters) as `submittals-<project>-<log>-<date>.xlsx`, or for All
 * projects `submittals-all-projects-<log>-<date>.xlsx` (one sheet led by a Project column, built by the API).
 */
export function useExport(scope: ExportScope): UseMutationResult<void, Error, SubmittalListQuery> {
  const api = useApiClient();
  return useMutation({
    mutationFn: async (query: SubmittalListQuery) => {
      const filters = filtersOf(query);
      const blob =
        scope.kind === 'all'
          ? await api.exportPortfolioSubmittals(filters)
          : await api.exportSubmittals(scope.projectId, filters);
      const code = scope.kind === 'all' ? ALL_PROJECTS_SLUG : scope.projectCode;
      downloadBlob(blob, exportFileName(code, query.logType, new Date()));
    },
  });
}
