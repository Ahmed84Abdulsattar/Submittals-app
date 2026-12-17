'use client';

import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import {
  LOG_TYPES,
  LogTypeSchema,
  type LogType,
  type PortfolioSubmittalQuery,
  type SubmittalPage,
} from '@innovo/contracts';
import type { CommandToken } from '@innovo/ui';
import { queryKeys, useApiClient } from '../../api';
import { usePermissions } from '../../session';
import { useNavItems } from '../use-nav-items';
import { commandMessages as m } from './messages';
import {
  addActions,
  addFiles,
  addPages,
  addProjects,
  addSubmittals,
  paletteGroups,
  vocabulary,
  type PaletteData,
  type PaletteProject,
} from './palette-items';

const SUBMITTAL_LIMIT = 6;
const FILE_LIMIT = 50;
/** A Ref fragment shorter than this lists too much to be useful. */
export const MIN_SEARCH = 2;

/**
 * The portfolio list queries for the palette's text and chips: `q`, the project chip, the status chip, one query per log
 * (the list takes one log type, D40): the log chip's log, else Shop Drawings, Material and As Built.
 */
export function submittalSearch(
  text: string,
  tokens: readonly CommandToken[],
  projects: readonly PaletteProject[],
): PortfolioSubmittalQuery[] | null {
  const q = text.trim();
  const code = tokens.find((t) => t.kind === 'project')?.value;
  const log = LogTypeSchema.safeParse(tokens.find((t) => t.kind === 'log')?.value);
  const status = tokens.find((t) => t.kind === 'status')?.value;
  if (q.length < MIN_SEARCH && !code) return null;
  const project = code
    ? projects.find((p) => p.code.toLowerCase() === code.toLowerCase())
    : undefined;
  const logTypes: readonly LogType[] = log.success ? [log.data] : LOG_TYPES;
  return logTypes.map((logType) => ({
    logType,
    pageSize: SUBMITTAL_LIMIT,
    ...(q ? { q } : {}),
    ...(project ? { projectIds: [project.id] } : {}),
    ...(status ? { status: [status] } : {}),
  }));
}

/** One list per log, taken in turns (SD, MS, AB, SD…) so every log shows its best matches within the group's limit. */
export function interleave<T>(lists: readonly (readonly T[])[]): T[] {
  const longest = Math.max(0, ...lists.map((l) => l.length));
  return Array.from({ length: longest }, (_, i) => lists.flatMap((l) => (i < l.length ? [l[i] as T] : []))).flat();
}

type SubmittalResult = UseQueryResult<SubmittalPage>;

/** Stable (module level), so TanStack Query keeps the combined result while the queries do not change. */
const combineSearch = (results: SubmittalResult[]) => ({
  items: interleave(results.map((r) => r.data?.items ?? [])),
  fetching: results.some((r) => r.isFetching),
});

/** The submittals matching the search in every log searched, interleaved; `fetching` while any log is still loading. */
function useSubmittalSearch(open: boolean, searches: readonly PortfolioSubmittalQuery[] | null) {
  const client = useApiClient();
  return useQueries({
    queries: (searches ?? []).map((query) => ({
      queryKey: ['palette', 'submittals', query],
      queryFn: () => client.listPortfolioSubmittals(query),
      enabled: open,
      staleTime: 30_000,
    })),
    combine: combineSearch,
  });
}

function useLists(open: boolean) {
  const client = useApiClient();
  const { can } = usePermissions();
  const projects = useQuery({
    queryKey: queryKeys.projects(),
    queryFn: () => client.listProjects(),
    enabled: open,
  });
  const fileQuery = { pageSize: FILE_LIMIT };
  const files = useQuery({
    queryKey: queryKeys.files(fileQuery),
    queryFn: () => client.listFiles(fileQuery),
    enabled: open && can('sync:manage'),
  });
  return {
    projects: projects.data?.items ?? [],
    files: files.data?.items ?? [],
    /** How many files are searched when there are more; null when all of them are. */
    newestFiles: (files.data?.total ?? 0) > FILE_LIMIT ? FILE_LIMIT : null,
  };
}

/**
 * What the palette lists, from the existing list endpoints while it is open (no new contract): pages (role-gated),
 * projects, files (admins), submittals by Ref No. (server search on the portfolio list, `q`) and the actions. The
 * palette filters pages, projects, files and actions itself; submittals arrive filtered.
 */
export function usePaletteEntries(open: boolean) {
  const { can } = usePermissions();
  const admin = can('users:manage');
  const canUpload = can('sync:run') || can('legacy:import');
  const pages = useNavItems();
  const lists = useLists(open);
  const [search, setSearch] = useState<PortfolioSubmittalQuery[] | null>(null);
  const submittals = useSubmittalSearch(open, search);
  const onSearch = useCallback(
    (text: string, tokens: readonly CommandToken[]) =>
      setSearch(submittalSearch(text, tokens, lists.projects)),
    [lists.projects],
  );
  const data = useMemo<PaletteData>(() => {
    const d: PaletteData = { items: [], targets: new Map() };
    const codeOf = (id: string) => lists.projects.find((p) => p.id === id)?.code ?? '';
    addPages(d, pages);
    addProjects(d, lists.projects, admin);
    if (search !== null) addSubmittals(d, submittals.items, codeOf);
    addFiles(d, lists.files);
    addActions(d, { canUpload });
    return d;
  }, [lists.projects, lists.files, submittals.items, search, pages, admin, canUpload]);
  const groups = useMemo(() => paletteGroups(lists.newestFiles), [lists.newestFiles]);
  const vocab = useMemo(() => vocabulary(lists.projects), [lists.projects]);
  return {
    ...data,
    groups,
    emptyText: lists.newestFiles === null ? m.empty : m.emptyNewest(lists.newestFiles),
    vocabulary: vocab,
    onSearch,
    loading: search !== null && submittals.fetching,
    projects: lists.projects,
  };
}
