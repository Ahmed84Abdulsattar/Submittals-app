'use client';

import { useState } from 'react';
import type { IdeaStatus } from '@innovo/contracts';
import { useIdeas } from './use-ideas';

export const PAGE_SIZES = [12, 24, 48] as const;

export type IdeaOrder = 'votes' | 'createdAt';

export interface IdeaFilters {
  q: string;
  status: IdeaStatus | null;
}

const noFilters: IdeaFilters = { q: '', status: null };
export const hasFilters = (f: IdeaFilters): boolean => f.q.trim() !== '' || f.status !== null;

/** Filters, order (most votes first), paging and the list query of the page. Any change goes back to page 1. */
export function useIdeaSearch() {
  const [filters, setFilters] = useState<IdeaFilters>(noFilters);
  const [order, setOrder] = useState<IdeaOrder>('votes');
  const [paging, setPaging] = useState({ page: 1, pageSize: PAGE_SIZES[0] as number });
  const firstPage = () => setPaging((p) => ({ ...p, page: 1 }));
  const ideas = useIdeas({
    q: filters.q.trim() === '' ? undefined : filters.q.trim(),
    status: filters.status === null ? undefined : [filters.status],
    sort: { field: order, direction: 'desc' },
    ...paging,
  });
  const change = (patch: Partial<IdeaFilters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    firstPage();
  };
  return {
    filters,
    order,
    paging,
    ideas,
    change,
    clear: () => change(noFilters),
    reorder: (next: IdeaOrder) => {
      setOrder(next);
      firstPage();
    },
    /** The last idea of a page was deleted: show the page before it, never an empty one. */
    afterDelete: (ideaId: string) => {
      const emptied = (ideas.data?.items ?? []).every((i) => i.id === ideaId);
      if (emptied) setPaging((p) => ({ ...p, page: Math.max(1, p.page - 1) }));
    },
    setPage: (page: number) => setPaging((p) => ({ ...p, page })),
    setPageSize: (pageSize: number) => setPaging({ page: 1, pageSize }),
  };
}
