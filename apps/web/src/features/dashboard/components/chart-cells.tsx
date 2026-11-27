import { BarChart, DonutChart, PercentBarChart, formatAxisPercent } from '@innovo/ui';
import type { BreakdownBar, KpiSummary } from '@innovo/contracts';
import { formatCount, formatPercent } from '@/shared/project';
import { useWideScreen } from '../hooks/use-wide-screen';
import {
  breakdownRows,
  breakdownSeries,
  donutSlices,
  rejectionLimit,
  rejectionRows,
  statusByGroupRows,
  statusByGroupSeries,
} from '../chart-data';
import { dashboardMessages } from '../messages';

const text = dashboardMessages.charts;

const percentLabel = (v: number) => `${v.toFixed(1)}%`;

/** Letters-only status split: the donut with its letter list (share first, count second), centre = Total. */
export function StatusSplitChart({ kpis }: { kpis: KpiSummary }) {
  // Desktop: the letter list sits beside the ring even in a 4-column card, so row 2 stays about 360 px tall.
  const wide = useWideScreen();
  return (
    <DonutChart
      className="h-full"
      legend={wide ? 'side' : 'auto'}
      center
      title={text.statusTitle}
      description={text.statusDescription}
      data={donutSlices(kpis)}
      centre={{ value: formatCount(kpis.tiles.total), caption: text.statusCaption }}
    />
  );
}

/** Bars of the rejection rate. The target is the API's figure, which comes from the project settings. */
export function RejectionChart({ kpis }: { kpis: KpiSummary }) {
  const target = kpis.rejection.target;
  const targetPercent = target === null ? null : target * 100;
  const rows = rejectionRows(kpis);
  const limit = rejectionLimit(rows);
  const overall = kpis.rejection.rate === null ? '' : ` ${text.rejectionOverall(percentLabel(kpis.rejection.rate * 100))}`;
  // The target is a setting ("10%"), not a measured rate: no forced decimal.
  const targetText = target === null ? '' : formatPercent(target);
  const base = target === null ? text.rejectionNoTarget : text.rejectionDescription(targetText);
  return (
    <BarChart
      className="h-full"
      title={text.rejectionTitle}
      description={`${base}${overall}`}
      limit={limit}
      data={rows}
      categoryLabel={kpis.byProject.length > 0 ? dashboardMessages.projects.project : text.disciplineCategory}
      series={[{ key: 'rate', label: text.rejectionSeries, color: 'C' }]}
      target={targetPercent === null ? undefined : { value: targetPercent, label: text.target(targetText) }}
      center
      emphasis={targetPercent === null ? undefined : { above: 'C', below: 'steel' }}
      valueFormatter={percentLabel}
      tickFormatter={formatAxisPercent}
      sort="value"
      endLabels
      horizontal
      height={Math.min(300, Math.max(200, Math.min(rows.length, limit) * 32 + 60))}
    />
  );
}

/** Status by group: one segment per status letter, in the template's group order. */
export function GroupChart({ kpis }: { kpis: KpiSummary }) {
  return (
    <PercentBarChart
      className="h-full"
      title={text.groupTitle}
      description={text.groupDescription}
      data={statusByGroupRows(kpis.statusByGroup)}
      categoryLabel={text.groupCategory}
      series={statusByGroupSeries(kpis.statusByGroup)}
    />
  );
}

interface BreakdownProps {
  title: string;
  description: string;
  category: string;
  bars: readonly BreakdownBar[];
  /** Nominal categories (disciplines, locations) sort by total; ordinal ones keep the template's code order. */
  ordinal?: boolean;
  /** Rows shown before "Show all". */
  limit?: number;
}

export function BreakdownChart({ title, description, category, bars, ordinal, limit }: BreakdownProps) {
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
    />
  );
}
