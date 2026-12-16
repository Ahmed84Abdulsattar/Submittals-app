'use client';

import type { IssueCategoryGroup } from '@innovo/contracts';
import { BarChart, ErrorState } from '@innovo/ui';
import { busyMessageOf } from '@/shared/api';
import { useIssueCategories } from '../hooks/use-issues';
import { issuesMessages } from '../messages';

const m = issuesMessages.categories;

/** Open work in the attention colour, closed in the done colour: the same as the status tags of the list below. */
const SERIES = [
  { key: 'open', label: m.open, color: 'notSubmitted' },
  { key: 'closed', label: m.closed, color: 'approved' },
] as const;

const rowOf = ({ category, open, closed }: IssueCategoryGroup) => ({ label: category ?? m.none, open, closed });

/** Issues are whole: an axis of a few issues prints no "0.5". */
const wholeTick = (value: number): string => (Number.isInteger(value) ? String(value) : '');

/**
 * What the issues of the impact log are about (ADR-0023): open and closed issues per impact category, counted by the API
 * over the whole log, so the search, the status filter and the page of the list never change it. The header switch shows
 * the same numbers as a table. Nothing is drawn while the log has no issue (the list says so).
 */
export function ImpactCategoriesChart() {
  const categories = useIssueCategories('IMPACT');
  if (categories.isError) {
    return (
      <ErrorState
        title={m.loadFailed}
        message={busyMessageOf(categories.error) ?? issuesMessages.table.loadFailed.message}
        onRetry={() => void categories.refetch()}
      />
    );
  }
  if (categories.data?.items.length === 0) return null;
  return (
    <BarChart
      title={m.title}
      description={m.description}
      categoryLabel={m.category}
      data={(categories.data?.items ?? []).map(rowOf)}
      series={SERIES}
      loading={categories.isPending}
      tickFormatter={wholeTick}
      height={categories.isPending ? 200 : undefined}
      stacked
      horizontal
    />
  );
}
