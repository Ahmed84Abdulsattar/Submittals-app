import { BarChart, DonutChart, PercentBarChart, formatAxisPercent } from '@innovo/ui';
import type { KpiSummary } from '@innovo/contracts';
import { formatCount, formatPercent } from '@/shared/project';
import { BreakdownChart, openBar } from '@/shared/kpi';
import { useOpenRows } from '../hooks/use-open-rows';
import { useWideScreen } from '../hooks/use-wide-screen';
import {
  donutSlices,
  rejectionLimit,
  rejectionRows,
  statusByGroupRows,
  statusByGroupSeries,
} from '../chart-data';
import { dashboardMessages } from '../messages';
import { categoryTable, groupTable } from '../status-table';

const text = dashboardMessages.charts;

const percentLabel = (v: number) => `${v.toFixed(1)}%`;

/** Letters-only status split: the donut with its letter list (share first, count second), centre = Total. */
export function StatusSplitChart({ kpis }: { kpis: KpiSummary }) {
  // Desktop: the letter list sits beside the ring even in a 4-column card, so row 2 stays about 360 px tall.
  const wide = useWideScreen();
  const open = useOpenRows();
  return (
    <DonutChart
      className="h-full"
      legend={wide ? 'side' : 'auto'}
      center
      title={text.statusTitle}
      description={text.statusDescription}
      data={donutSlices(kpis)}
      onOpen={open && ((slice) => open({ status: slice.code ? [slice.code] : [] }))}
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
  const open = useOpenRows();
  return (
    <PercentBarChart
      className="h-full"
      title={text.groupTitle}
      description={text.groupDescription}
      data={statusByGroupRows(kpis.statusByGroup)}
      categoryLabel={text.groupCategory}
      series={statusByGroupSeries(kpis.statusByGroup)}
      table={groupTable(kpis)}
      openRow={open && openBar((group) => open({ group: [group] }))}
    />
  );
}

/** By category in the template's order; as a table it is the Excel's "Status by category". */
export function CategoryChart({ kpis, limit }: { kpis: KpiSummary; limit: number }) {
  const open = useOpenRows();
  return (
    <BreakdownChart
      title={text.categoryTitle}
      description={text.categoryDescription}
      category={text.categoryCategory}
      bars={kpis.byCategory}
      ordinal
      limit={limit}
      table={categoryTable(kpis)}
      onOpen={open && ((category) => open({ category: [category] }))}
    />
  );
}

export function DisciplineChart({ kpis, limit }: { kpis: KpiSummary; limit?: number }) {
  const open = useOpenRows();
  return (
    <BreakdownChart
      title={text.disciplineTitle}
      description={text.disciplineDescription}
      category={text.disciplineCategory}
      bars={kpis.byDiscipline}
      limit={limit}
      onOpen={open && ((discipline) => open({ discipline: [discipline] }))}
    />
  );
}

/** By building / block (Location 2): Shop Drawings and As Built of one project. */
export function LocationChart({ kpis }: { kpis: KpiSummary }) {
  const open = useOpenRows();
  return (
    <BreakdownChart
      title={text.locationTitle}
      description={text.locationDescription}
      category={text.locationCategory}
      bars={kpis.byLocation2}
      onOpen={open && ((location) => open({ location2: [location] }))}
    />
  );
}
