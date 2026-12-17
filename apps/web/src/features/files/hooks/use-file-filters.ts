'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useMemo } from 'react';
import { fileQueryFromParams, fileQueryToParams, type FileListQuery } from '@innovo/contracts';
import { hrefOf, replaceUrl } from '@/shared/navigation';

export type FileFilters = Omit<FileListQuery, 'page' | 'pageSize'>;

export interface FileFilterState {
  filters: FileFilters;
  setFilters: (next: FileFilters) => void;
}

const KEYS = ['projectId', 'logType', 'status', 'uploadedBy', 'from', 'to'] as const satisfies readonly (keyof FileFilters)[];

/** The filters in a query string, e.g. `?status=WAITING`; a value the API would refuse is left out, the others still count. */
export function readFileFilters(params: URLSearchParams): FileFilters {
  const filters: FileFilters = {};
  for (const key of KEYS) {
    const value = params.get(key);
    if (!value) continue;
    const one = fileQueryFromParams(new URLSearchParams({ [key]: value }));
    if (one.success) Object.assign(filters, one.data);
  }
  // The Status field holds one status: what it shows is what is applied.
  return filters.status === undefined ? filters : { ...filters, status: filters.status.slice(0, 1) };
}

/** The filters of the Files page in the URL, so Import can link to the waiting or refused files, and Back returns to them. */
export function useUrlFileFilters(): FileFilterState {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const filters = useMemo(() => readFileFilters(new URLSearchParams(search)), [search]);
  const setFilters = useCallback((next: FileFilters) => replaceUrl(hrefOf(pathname, fileQueryToParams(next))), [pathname]);
  return { filters, setFilters };
}
