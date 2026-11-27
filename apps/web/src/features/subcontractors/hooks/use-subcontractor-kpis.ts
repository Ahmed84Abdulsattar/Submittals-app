'use client';

import { useQuery } from '@tanstack/react-query';
import type { KpiSummary, SubcontractorQuery } from '@innovo/contracts';
import { queryKeys, useApiClient } from '@/shared/api';
import { useKept } from '@/shared/navigation';
import { projectFilters, type ReportFilters } from '@/shared/filters';
import type { LeagueRow } from '../lib/list-view';

export interface SubcontractorData {
  /** The KPI summary behind the ledger (the chosen project, or every project). */
  kpis: KpiSummary | undefined;
  /** The league rows: the project's subcontractors, or the directory across projects (with their project count). */
  rows: readonly LeagueRow[] | undefined;
  isLoading: boolean;
  /** The figures on screen are the previous ones while the new ones load (D55). */
  refreshing: boolean;
  error: Error | null;
  retry: () => void;
}

/** The directory takes every filter but the subcontractor itself (the rows are the subcontractors). */
export function directoryQuery(filters: ReportFilters): SubcontractorQuery {
  const { subcontractor, ...rest } = filters;
  void subcontractor;
  return rest;
}

/** One project: its KPI summary carries the ledger and the per-subcontractor rows. */
function useProjectLeague(projectId: string | null, filters: ReportFilters) {
  const client = useApiClient();
  const scoped = projectFilters(filters);
  return useQuery({
    queryKey: queryKeys.kpis(projectId ?? '', scoped),
    queryFn: () => client.getKpis(projectId ?? '', scoped),
    enabled: projectId !== null,
  });
}

/** Every project (D42): the portfolio KPIs for the ledger, the subcontractor directory (merged by key) for the rows. */
function usePortfolioLeague(enabled: boolean, filters: ReportFilters) {
  const client = useApiClient();
  const query = directoryQuery(filters);
  const kpis = useQuery({
    queryKey: queryKeys.portfolioKpis(filters),
    queryFn: () => client.getPortfolioKpis(filters),
    enabled,
  });
  const directory = useQuery({
    queryKey: queryKeys.subcontractors(query),
    queryFn: () => client.listSubcontractors(query),
    enabled,
  });
  return { kpis, directory };
}

type Shown = Pick<SubcontractorData, 'kpis' | 'rows'>;

/**
 * The ledger and the league rows for the chosen project, or across every project when none is chosen. D55: on a project
 * or filter switch the previous ledger and rows stay (`refreshing`: dim them) until both new answers are in.
 */
export function useSubcontractorKpis(projectId: string | null, filters: ReportFilters): SubcontractorData {
  const project = useProjectLeague(projectId, filters);
  const { kpis, directory } = usePortfolioLeague(projectId === null, filters);
  const one = projectId !== null;
  const ledger = one ? project.data : kpis.data;
  const rows = one ? project.data?.subcontractors : directory.data?.items;
  const shown = useKept<Shown>(ledger && rows ? { kpis: ledger, rows } : undefined, [ledger, rows]);
  const pending = one ? project.isPending : kpis.isPending || directory.isPending;
  return {
    kpis: shown.value?.kpis,
    rows: shown.value?.rows,
    isLoading: pending && shown.value === undefined,
    refreshing: shown.stale,
    error: one ? project.error : (kpis.error ?? directory.error),
    retry: () => {
      if (one) void project.refetch();
      else {
        void kpis.refetch();
        void directory.refetch();
      }
    },
  };
}
