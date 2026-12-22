'use client';

import { useState } from 'react';
import { ISSUE_SORT_FIELDS, IssueStatusSchema, type IssueListQuery, type IssueStatus, type IssueType } from '@innovo/contracts';
import type { SortState } from '@innovo/ui';
import { LIST_PAGE_SIZE } from '@/shared/lists';

export const PAGE_SIZE = LIST_PAGE_SIZE;

type SortField = (typeof ISSUE_SORT_FIELDS)[number];

const toSortField = (columnId: string): SortField | null =>
  (ISSUE_SORT_FIELDS as readonly string[]).includes(columnId) ? (columnId as SortField) : null;

interface Filters {
  q: string;
  /** '' = every project; the issues that name no project are then listed too. */
  projectId: string;
  status: IssueStatus | null;
}

const NO_FILTERS: Filters = { q: '', projectId: '', status: null };

/** Project, search, status, sort and page of one sheet, as the query the API understands. */
export function useIssueList(type: IssueType) {
  const [filters, setFilters] = useState(NO_FILTERS);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<SortState | null>(null);
  const field = sort ? toSortField(sort.columnId) : null;
  const { q, projectId, status } = filters;
  const query: IssueListQuery = {
    type: [type],
    page,
    pageSize: PAGE_SIZE,
    ...(q ? { q } : {}),
    ...(projectId ? { project: [projectId] } : {}),
    ...(status ? { status: [status] } : {}),
    ...(sort && field ? { sort: { field, direction: sort.direction } } : {}),
  };
  const change = (patch: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };
  const changeSort = (next: SortState | null) => {
    setSort(next);
    setPage(1);
  };
  return {
    ...filters,
    page,
    sort,
    query,
    filtered: q !== '' || projectId !== '' || status !== null,
    setPage,
    changeSort,
    search: (text: string | undefined) => change({ q: text ?? '' }),
    filterProject: (id: string) => change({ projectId: id }),
    filterStatus: (value: string) => change({ status: IssueStatusSchema.safeParse(value).data ?? null }),
    clear: () => change(NO_FILTERS),
  };
}

export type IssueList = ReturnType<typeof useIssueList>;
