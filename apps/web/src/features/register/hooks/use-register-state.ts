'use client';

import { SUBMITTAL_SORT_FIELDS, type SubmittalFilters, type SubmittalListQuery } from '@innovo/contracts';
import type { SortState } from '@innovo/ui';
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PROJECT_PARAM, writeProjectChoice } from '@/shared/filters';
import { hrefOf, replaceUrl } from '@/shared/navigation';
import { buildRegisterParams, parseRegisterParams, type RegisterUrlState } from '../lib/url-state';

type SortField = (typeof SUBMITTAL_SORT_FIELDS)[number];
type FilterPatch = Partial<Omit<SubmittalFilters, 'sort'>>;

export interface RegisterState {
  /** `?project=` as written in the URL; null (no parameter) means All projects (D49). */
  projectId: string | null;
  query: SubmittalListQuery;
  openId: string | null;
  setFilters: (patch: FilterPatch) => void;
  setSort: (sort: SortState | null) => void;
  setPage: (page: number) => void;
  setPageSize: (pageSize: number) => void;
  open: (submittalId: string) => void;
  close: () => void;
  /**
   * Switches the project (`?project=`; "" is All projects and removes it), keeping the log and the filters and dropping
   * the open row and the page.
   */
  selectProject: (projectId: string) => void;
}

function isSortField(value: string): value is SortField {
  return (SUBMITTAL_SORT_FIELDS as readonly string[]).includes(value);
}

/**
 * Every change is built from the latest search string written (a ref), not from the one of the last render, so two
 * changes in quick succession (e.g. project, then log type) both land. Written in the browser (D55): no server round trip.
 */
function useUrlWriter() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const latest = useRef(search);
  useEffect(() => {
    latest.current = search;
  }, [search]);
  const write = useCallback(
    (change: (params: URLSearchParams, current: RegisterUrlState) => URLSearchParams) => {
      const params = new URLSearchParams(latest.current);
      const qs = change(params, parseRegisterParams(params)).toString();
      latest.current = qs;
      replaceUrl(hrefOf(pathname, qs));
    },
    [pathname],
  );
  return { search, write };
}

/**
 * The open row follows the URL, but opening and closing apply at once (before the URL catches up), so the drawer can
 * render inside the same frame as a View Transition. Any other URL change (back / forward) wins.
 */
function useOpenRow(urlOpenId: string | null) {
  const [local, setLocal] = useState<{ id: string | null } | null>(null);
  const [seen, setSeen] = useState(urlOpenId);
  if (seen !== urlOpenId) {
    setSeen(urlOpenId);
    setLocal(null);
  }
  return { openId: local ? local.id : urlOpenId, setLocal };
}

/** `?project=`; none (or empty) is All projects. */
function projectOf(search: string): string | null {
  const raw = new URLSearchParams(search).get(PROJECT_PARAM);
  return raw === null || raw === '' ? null : raw;
}

/** Another project ("" = All projects): the log and filters stay, the page and the open row go. */
function withProject(params: URLSearchParams, current: RegisterUrlState, chosen: string): URLSearchParams {
  const next = buildRegisterParams(params, { query: { ...current.query, page: 1 }, openId: null });
  if (chosen === '') next.delete(PROJECT_PARAM);
  else next.set(PROJECT_PARAM, chosen);
  return next;
}

/** Register filters, sort, page, project and the open row, kept in the URL query string. */
export function useRegisterState(): RegisterState {
  const { search, write } = useUrlWriter();
  const state = useMemo(() => parseRegisterParams(new URLSearchParams(search)), [search]);
  const { openId, setLocal } = useOpenRow(state.openId);
  const update = useCallback(
    (change: (current: RegisterUrlState) => RegisterUrlState) =>
      write((params, current) => buildRegisterParams(params, change(current))),
    [write],
  );
  const projectId = useMemo(() => projectOf(search), [search]);

  return {
    projectId,
    query: state.query,
    openId,
    setFilters: (patch) => update((s) => ({ ...s, query: { ...s.query, ...patch, page: 1 } })),
    setSort: (sort) => {
      const next = sort && isSortField(sort.columnId) ? { field: sort.columnId, direction: sort.direction } : undefined;
      update((s) => ({ ...s, query: { ...s.query, sort: next, page: 1 } }));
    },
    setPage: (page) => update((s) => ({ ...s, query: { ...s.query, page } })),
    setPageSize: (pageSize) => update((s) => ({ ...s, query: { ...s.query, pageSize, page: 1 } })),
    open: (submittalId) => {
      setLocal({ id: submittalId });
      update((s) => ({ ...s, openId: submittalId }));
    },
    close: () => {
      setLocal({ id: null });
      update((s) => ({ ...s, openId: null }));
    },
    selectProject: (chosen) => {
      if (chosen !== '') writeProjectChoice(chosen);
      write((params, current) => withProject(params, current, chosen));
    },
  };
}
