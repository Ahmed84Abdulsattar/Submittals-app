import { PercentBarChart, type ChartRow, type ChartSeries, type ChartTable } from '@innovo/ui';
import type { BreakdownBar } from '@innovo/contracts';
import { displayLabel } from './display-label';
import { kpiMessages } from './messages';

const text = kpiMessages.buckets;

/**
 * Series of the 100 % stacked bars: every KPI bucket, so the bars total 100 %. Letters-only (A·B, C·D, UR, NS, E·TR) in
 * the legend and segments; the meaning is the description. Colours come from the status map (a bucket takes its first
 * letter's colour), never from a project's status group.
 */
export function breakdownSeries(): ChartSeries[] {
  return [
    { key: 'approved', label: text.approved, color: 'A', code: 'A·B', description: text.approved, countKey: 'approvedCount' },
    { key: 'rejected', label: text.rejected, color: 'C', code: 'C·D', description: text.rejected, countKey: 'rejectedCount' },
    { key: 'underReview', label: text.underReview, color: 'UR', code: 'UR', description: text.underReview, countKey: 'underReviewCount' },
    { key: 'notSubmitted', label: text.notSubmitted, color: 'NS', code: 'NS', description: text.notSubmitted, countKey: 'notSubmittedCount' },
    { key: 'other', label: text.other, color: 'E', code: 'E·TR', description: text.other, countKey: 'otherCount' },
  ];
}

/** One 100 % bar per breakdown entry (discipline, group, category, Location 2): the API's rates and counts. */
export function breakdownRows(bars: readonly BreakdownBar[]): ChartRow[] {
  return bars.map((b) => ({
    label: displayLabel(b.label),
    value: b.label,
    total: b.total,
    approved: b.approved.rate,
    rejected: b.reviseOrRejected.rate,
    underReview: b.underReview.rate,
    notSubmitted: b.notSubmitted.rate,
    other: b.other.rate,
    approvedCount: b.approved.count,
    rejectedCount: b.reviseOrRejected.count,
    underReviewCount: b.underReview.count,
    notSubmittedCount: b.notSubmitted.count,
    otherCount: b.other.count,
  }));
}

/** What a click on a bar does; a bar without submittals opens nothing. */
export const openBar = (onOpen: (value: string) => void) => (row: ChartRow) =>
  Number(row.total) > 0 ? () => onOpen(String(row.value)) : undefined;

interface BreakdownProps {
  title: string;
  description: string;
  category: string;
  bars: readonly BreakdownBar[];
  /** Nominal categories (disciplines, locations) sort by total; ordinal ones keep the template's code order. */
  ordinal?: boolean;
  /** Rows shown before "Show all". */
  limit?: number;
  /** Counts to show under "Show as table" in place of the shares of the bars. */
  table?: ChartTable;
  /** Makes the bars clickable: the value of the bar (as the filter of the register knows it). */
  onOpen?: (value: string) => void;
}

/** 100 % bars per discipline, category or location: the dashboards and the subcontractor page draw them the same way. */
export function BreakdownChart({ title, description, category, bars, ordinal, limit, table, onOpen }: BreakdownProps) {
  return (
    <PercentBarChart
      className="h-full"
      title={title}
      description={description}
      data={breakdownRows(bars)}
      categoryLabel={category}
      series={breakdownSeries()}
      sort={ordinal ? 'given' : 'total'}
      limit={limit}
      table={table}
      openRow={onOpen && openBar(onOpen)}
    />
  );
}
