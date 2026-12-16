'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { queryKeys, useApiClient } from '@/shared/api';
import type { ReportFilters } from '@/shared/filters';
import { stepQuery, type Step, type Weeks } from '../lib/look-ahead';

/** One page of one list. The previous rows stay, dimmed, while the new ones load (D55). */
export function useStep(step: Step, weeks: Weeks, filters: ReportFilters, page: number) {
  const client = useApiClient();
  const query = stepQuery(step, weeks, filters, page);
  return useQuery({
    queryKey: queryKeys.portfolioSubmittals(query),
    queryFn: () => client.listPortfolioSubmittals(query),
    placeholderData: keepPreviousData,
  });
}

/** The KPI summary of the same selection: how many are already past their date. */
export function useLateCounts(filters: ReportFilters) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.portfolioKpis(filters),
    queryFn: () => client.getPortfolioKpis(filters),
    placeholderData: keepPreviousData,
  });
}
