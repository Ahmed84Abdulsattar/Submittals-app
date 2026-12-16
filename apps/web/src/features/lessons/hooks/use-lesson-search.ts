'use client';

import { useState } from 'react';
import { noFilters, rangeIsValid, type LessonFilters } from '../components/lessons-toolbar';
import { useLessons } from './use-lessons';

export const PAGE_SIZES = [12, 24, 48] as const;

const emptyToUndefined = (value: string): string | undefined => (value.trim() === '' ? undefined : value.trim());

/** Filters, paging and the list query of the page. Any filter change goes back to page 1; the order is newest first. */
export function useLessonSearch() {
  const [filters, setFilters] = useState<LessonFilters>(noFilters);
  const [paging, setPaging] = useState({ page: 1, pageSize: PAGE_SIZES[0] as number });
  const ordered = rangeIsValid(filters);
  const lessons = useLessons({
    q: emptyToUndefined(filters.q),
    dateFrom: ordered ? emptyToUndefined(filters.dateFrom) : undefined,
    dateTo: ordered ? emptyToUndefined(filters.dateTo) : undefined,
    ...(filters.waiting ? { review: 'waiting' as const } : {}),
    sort: { field: 'date', direction: 'desc' },
    ...paging,
  });
  const change = (patch: Partial<LessonFilters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPaging((p) => ({ ...p, page: 1 }));
  };
  return {
    filters,
    paging,
    lessons,
    change,
    clear: () => change({ ...noFilters }),
    setPage: (page: number) => setPaging((p) => ({ ...p, page })),
    setPageSize: (pageSize: number) => setPaging({ page: 1, pageSize }),
  };
}
