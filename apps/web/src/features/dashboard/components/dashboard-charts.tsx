import type { ReactNode } from 'react';
import { cx, entranceStep } from '@innovo/ui';
import type { KpiSummary } from '@innovo/contracts';
import { BreakdownChart, MonthlyProgressChart } from '@/shared/kpi';
import { dashboardMessages } from '../messages';
import { ReviewTimesCard } from './review-times';
import { CategoryChart, GroupChart, RejectionChart, StatusSplitChart } from './chart-cells';

const text = dashboardMessages.charts;

/** Desktop spans of the 12-column grid (docs/design/v2-direction.md 14.3); tablets: pairs of 6 share a row, the rest is full. */
type Span = 4 | 6 | 8 | 12;
const SPAN: Record<Span, string> = {
  4: 'md:col-span-6 xl:col-span-4',
  6: 'md:col-span-3 xl:col-span-6',
  8: 'md:col-span-6 xl:col-span-8',
  12: 'md:col-span-6 xl:col-span-12',
};

interface Slot {
  key: string;
  span: Span;
  node: ReactNode;
}

/**
 * One grid row of up to two surfaces. The shell's entrance conductor runs them by row, not per card (14.4.2): each row
 * 40 ms after the one above, the end-side card 30 ms after the start-side one. A row whose partner is missing gives its
 * surface the whole width, so no half-empty row is left. The cards of a row end together (each fills its cell): a short
 * card beside a tall one left a hole of page background under it.
 */
function Row({ index, slots }: { index: number; slots: readonly Slot[] }) {
  return (
    <>
      {slots.map((slot, col) => (
        <div key={slot.key} {...entranceStep('surface', { row: index, col })} className={cx('min-w-0 [&>*]:h-full', SPAN[slots.length === 1 ? 12 : slot.span])}>
          {slot.node}
        </div>
      ))}
    </>
  );
}

type Slots = readonly (Slot | false)[];

interface GroupProps {
  id: string;
  title: string;
  /** Index of the group's first row on the page (the entrance runs by row). */
  first: number;
  rows: readonly Slots[];
}

/**
 * A named part of the page ("Where we stand"): its heading, then its rows on the 12-column grid. Rows and groups with
 * nothing to show are left out, so no heading stands over an empty space.
 */
function Group({ id, title, first, rows }: GroupProps) {
  const filled = rows.map((slots) => slots.filter((s): s is Slot => s !== false)).filter((slots) => slots.length > 0);
  if (filled.length === 0) return null;
  return (
    <section aria-labelledby={id} className="mt-8 first-of-type:mt-0">
      <h2 id={id} className="mb-3 ps-1 text-base font-semibold text-fg">
        {title}
      </h2>
      <div className="grid grid-cols-1 gap-5 md:grid-cols-6 xl:grid-cols-12">
        {filled.map((slots, i) => (
          <Row key={slots[0]?.key} index={first + i} slots={slots} />
        ))}
      </div>
    </section>
  );
}

/** Status split of the one log in view (D40: logs are never combined, so there is no "By log" chart beside it). */
const status = (kpis: KpiSummary): Slot => ({ key: 'status', span: 4, node: <StatusSplitChart kpis={kpis} /> });

const discipline = (kpis: KpiSummary, span: Span, limit?: number): Slot | false =>
  kpis.byDiscipline.length > 0 && {
    key: 'discipline',
    span,
    node: <BreakdownChart title={text.disciplineTitle} description={text.disciplineDescription} category={text.disciplineCategory} bars={kpis.byDiscipline} limit={limit} />,
  };

const category = (kpis: KpiSummary, span: Span, limit: number): Slot | false =>
  kpis.byCategory.length > 0 && {
    key: 'category',
    span,
    node: <CategoryChart kpis={kpis} limit={limit} />,
  };

const group = (kpis: KpiSummary, span: Span): Slot | false =>
  kpis.statusByGroup.length > 0 && { key: 'group', span, node: <GroupChart kpis={kpis} /> };

const rejection = (kpis: KpiSummary, span: Span): Slot => ({ key: 'rejection', span, node: <RejectionChart kpis={kpis} /> });

const progress = (kpis: KpiSummary, span: Span): Slot => ({
  key: 'progress',
  span,
  node: <MonthlyProgressChart className="h-full" progress={kpis.monthlyProgress} description={text.progressDescription} />,
});

const review = (kpis: KpiSummary, span: Span): Slot | false =>
  kpis.reviewTimes !== null && { key: 'review', span, node: <ReviewTimesCard className="h-full" times={kpis.reviewTimes} /> };

/**
 * By category is capped at the discipline row count beside it (then Show all), and both put the names beside the bars
 * (audit D54: one label placement per row), so the pair ends together.
 */
const categoryCap = (kpis: KpiSummary) => Math.max(4, kpis.byDiscipline.length);

const groups = text.groups;

/**
 * Portfolio. Where we stand: Projects on the whole width (beside the donut its last figures, Overdue first, were cut
 * off on a 1366 px laptop), Status split (4) | Status by group (8), then Rejection vs target; without groups the
 * rejection bars sit beside the donut. By discipline and category: the two side by side. Over time: Monthly progress |
 * Review time, in halves (a third was too narrow for the review table's "In time" column).
 */
function PortfolioRows({ kpis, projectsPanel }: { kpis: KpiSummary; projectsPanel: ReactNode }) {
  const projects: Slot = { key: 'projects', span: 12, node: projectsPanel };
  const byGroup = group(kpis, 8);
  const stand: readonly Slots[] = byGroup ? [[projects], [status(kpis), byGroup], [rejection(kpis, 12)]] : [[projects], [status(kpis), rejection(kpis, 8)]];
  return (
    <>
      <Group id="charts-stand" title={groups.stand} first={0} rows={stand} />
      <Group id="charts-breakdown" title={groups.breakdown} first={stand.length} rows={[[discipline(kpis, 6), category(kpis, 6, categoryCap(kpis))]]} />
      <Group id="charts-time" title={groups.time} first={stand.length + 1} rows={[[progress(kpis, 6), review(kpis, 6)]]} />
    </>
  );
}

const location = (kpis: KpiSummary): Slot | false =>
  kpis.byLocation2.length > 0 && {
    key: 'location',
    span: 6,
    node: <BreakdownChart title={text.locationTitle} description={text.locationDescription} category={text.locationCategory} bars={kpis.byLocation2} />,
  };

/**
 * Project. Where we stand: Status split (4) | Status by group (8); without groups the rejection bars take that place.
 * By discipline and category: Rejection (by discipline) | Discipline, Category (cap 8) | Building / block. Over time:
 * Monthly progress | Review time, in halves.
 */
function ProjectRows({ kpis }: { kpis: KpiSummary }) {
  const byGroup = group(kpis, 8);
  return (
    <>
      <Group id="charts-stand" title={groups.stand} first={0} rows={[[status(kpis), byGroup || rejection(kpis, 8)]]} />
      <Group
        id="charts-breakdown"
        title={groups.breakdown}
        first={1}
        rows={[[byGroup && rejection(kpis, 6), discipline(kpis, 6)], [category(kpis, 6, 8), location(kpis)]]}
      />
      <Group id="charts-time" title={groups.time} first={3} rows={[[progress(kpis, 6), review(kpis, 6)]]} />
    </>
  );
}

interface DashboardChartsProps {
  kpis: KpiSummary;
  /** Portfolio only: the projects table that leads row 1. */
  projectsPanel?: ReactNode;
}

/**
 * The charts of a KPI summary in three named groups, each on the asymmetric 12-column grid of v4 (6 on tablets, one
 * column on phones). The group names are the page's h2 headings, over the cards' h3. Every figure is the API's; the
 * charts only format.
 */
export function DashboardCharts({ kpis, projectsPanel }: DashboardChartsProps) {
  return (
    <div data-testid="dashboard-charts">
      {projectsPanel !== undefined ? <PortfolioRows kpis={kpis} projectsPanel={projectsPanel} /> : <ProjectRows kpis={kpis} />}
    </div>
  );
}
