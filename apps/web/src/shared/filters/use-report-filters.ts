'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useMemo } from 'react';
import { hrefOf, replaceUrl } from '../navigation';
import { buildReportParams, parseReportFilters, type ReportFilterPatch, type ReportFilters } from './report-filters';

export interface ReportFilterState {
  filters: ReportFilters;
  /** Changes some filters and keeps the others. */
  setFilters: (patch: ReportFilterPatch) => void;
  /** Removes every filter (the chosen project and the log stay: they pick the view, D40). */
  clear: () => void;
}

/** The report filters, read from and written to the URL query string (in the browser, no server round trip: D55). */
export function useReportFilters(): ReportFilterState {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const filters = useMemo(() => parseReportFilters(new URLSearchParams(search)), [search]);

  const write = useCallback(
    (next: ReportFilters) => {
      replaceUrl(hrefOf(pathname, buildReportParams(new URLSearchParams(search), next)));
    },
    [pathname, search],
  );
  const setFilters = useCallback((patch: ReportFilterPatch) => write({ ...filters, ...patch }), [write, filters]);
  const { projectIds, logType } = filters;
  const clear = useCallback(() => write({ projectIds, logType }), [write, projectIds, logType]);
  return { filters, setFilters, clear };
}
