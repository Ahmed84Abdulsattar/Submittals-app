import type { ReactNode } from 'react';
import { cx } from '@innovo/ui';
import type { KpiSummary } from '@innovo/contracts';
import { dashboardMessages } from '../messages';
import { ReviewTimesCard } from './review-times';
import {
  CategoryChart,
  DisciplineChart,
  GroupChart,
  LocationChart,
  MonthlyProgressChart,
  RejectionChart,
  StatusSplitChart,
} from './lazy-charts';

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
 * One grid row of up to two surfaces. A row whose partner is missing gives its surface the whole width, so no
 * half-empty row is left. The cards of a row end together (each fills its cell): a short card beside a tall one left a
 * hole of page background under it. Nothing moves on load.
 */
function Row({ slots }: { slots: readonly Slot[] }) {
  return (
    <>
      {slots.map((slot) => (
        <div key={slot.key} className={cx('min-w-0 [&>*]:h-full', SPAN[slots.length === 1 ? 12 : slot.span])}>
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
  rows: readonly Slots[];
}

/**
 * A named part of the page ("Status"): its heading, then its rows on the 12-column grid. Rows and groups with
 * nothing to show are left out, so no heading stands over an empty space.
 */
function Group({ id, title, rows }: GroupProps) {
  const filled = rows.map((slots) => slots.filter((s): s is Slot => s !== false)).filter((slots) => slots.length > 0);
  if (filled.length === 0) return null;
  return (
    <section aria-labelledby={id} className="mt-8 first-of-type:mt-0">
      <h2 id={id} className="mb-4 text-base font-semibold text-fg">
        {title}
      </h2>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-6 xl:grid-cols-12">
        {filled.map((slots) => (
          <Row key={slots[0]?.key} slots={slots} />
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
    node: <DisciplineChart kpis={kpis} limit={limit} />,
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
 * Portfolio. Status: Projects on the whole width (beside the donut its last figures, Overdue first, were cut
 * off on a 1366 px laptop), Status split (4) | Status by group (8), then Rejection vs target; without groups the
 * rejection bars sit beside the donut. By discipline and category: the two side by side. Trend: Monthly progress |
 * Review time, in halves (a third was too narrow for the review table's "In time" column).
 */
function PortfolioRows({ kpis, projectsPanel }: { kpis: KpiSummary; projectsPanel: ReactNode }) {
  const projects: Slot = { key: 'projects', span: 12, node: projectsPanel };
  const byGroup = group(kpis, 8);
  const stand: readonly Slots[] = byGroup ? [[projects], [status(kpis), byGroup], [rejection(kpis, 12)]] : [[projects], [status(kpis), rejection(kpis, 8)]];
  return (
    <>
      <Group id="charts-stand" title={groups.stand} rows={stand} />
      <Group id="charts-breakdown" title={groups.breakdown} rows={[[discipline(kpis, 6), category(kpis, 6, categoryCap(kpis))]]} />
      <Group id="charts-time" title={groups.time} rows={[[progress(kpis, 6), review(kpis, 6)]]} />
    </>
  );
}

const location = (kpis: KpiSummary): Slot | false =>
  kpis.byLocation2.length > 0 && {
    key: 'location',
    span: 6,
    node: <LocationChart kpis={kpis} />,
  };

/**
 * Project. Status: Status split (4) | Status by group (8); without groups the rejection bars take that place.
 * By discipline and category: Rejection (by discipline) | Discipline, Category (cap 8) | Building / block. Trend:
 * Monthly progress | Review time, in halves.
 */
function ProjectRows({ kpis }: { kpis: KpiSummary }) {
  const byGroup = group(kpis, 8);
  return (
    <>
      <Group id="charts-stand" title={groups.stand} rows={[[status(kpis), byGroup || rejection(kpis, 8)]]} />
      <Group
        id="charts-breakdown"
        title={groups.breakdown}
        rows={[[byGroup && rejection(kpis, 6), discipline(kpis, 6)], [category(kpis, 6, 8), location(kpis)]]}
      />
      <Group id="charts-time" title={groups.time} rows={[[progress(kpis, 6), review(kpis, 6)]]} />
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
