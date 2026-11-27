'use client';

import type { PortfolioSubmittalQuery, Project, SubmittalPage } from '@innovo/contracts';
import type { SortState } from '@innovo/ui';
import { keepPreviousData, useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { SUBMITTAL_SORT_FIELDS } from '@innovo/contracts';
import { useState } from 'react';
import { queryKeys, useApiClient } from '@/shared/api';

const PAGE_SIZE = 25;

type SortField = (typeof SUBMITTAL_SORT_FIELDS)[number];

function isSortField(value: string): value is SortField {
  return (SUBMITTAL_SORT_FIELDS as readonly string[]).includes(value);
}

interface View {
  /** The filters the view was made for: new filters start again on page 1. */
  scope: string;
  page: number;
  pageSize: number;
  sort: PortfolioSubmittalQuery['sort'];
}

export interface RecordsPage {
  query: UseQueryResult<SubmittalPage>;
  page: number;
  pageSize: number;
  sort: SortState | null;
  setPage: (page: number) => void;
  setPageSize: (pageSize: number) => void;
  setSort: (sort: SortState | null) => void;
}

/** One page of records across projects (server-side paging and sort), kept on the component, not in the URL. */
export function useRecordsPage(filters: PortfolioSubmittalQuery): RecordsPage {
  const api = useApiClient();
  const scope = JSON.stringify(filters);
  const [stored, setView] = useState<View>({ scope, page: 1, pageSize: PAGE_SIZE, sort: undefined });
  const view = stored.scope === scope ? stored : { ...stored, scope, page: 1 };
  const full: PortfolioSubmittalQuery = { ...filters, page: view.page, pageSize: view.pageSize, ...(view.sort ? { sort: view.sort } : {}) };
  const query = useQuery({
    queryKey: queryKeys.portfolioSubmittals(full),
    queryFn: () => api.listPortfolioSubmittals(full),
    placeholderData: keepPreviousData,
  });
  const update = (patch: Partial<View>) => setView({ ...view, ...patch });
  return {
    query,
    page: view.page,
    pageSize: view.pageSize,
    sort: view.sort ? { columnId: view.sort.field, direction: view.sort.direction } : null,
    setPage: (page) => update({ page }),
    setPageSize: (pageSize) => update({ pageSize, page: 1 }),
    setSort: (sort) =>
      update({ page: 1, sort: sort && isSortField(sort.columnId) ? { field: sort.columnId, direction: sort.direction } : undefined }),
  };
}

/** Stable (module-level) so TanStack Query keeps the same map until a project actually changes. */
const byId = (results: readonly UseQueryResult<Project>[]): ReadonlyMap<string, Project> =>
  new Map(results.flatMap((r) => (r.data ? [[r.data.id, r.data] as const] : [])));

/** The projects of the rows on screen (status names, review days and the drawer come from the project's settings). */
export function useProjectsById(ids: readonly string[]): ReadonlyMap<string, Project> {
  const api = useApiClient();
  const unique = [...new Set(ids)].sort();
  return useQueries({
    queries: unique.map((id) => ({ queryKey: queryKeys.project(id), queryFn: () => api.getProject(id) })),
    combine: byId,
  });
}
