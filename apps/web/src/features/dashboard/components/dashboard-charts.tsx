import type { ReactNode } from 'react';
import { cx, entranceStep } from '@innovo/ui';
import type { KpiSummary } from '@innovo/contracts';
import { MonthlyProgressChart } from '@/shared/kpi';
import { dashboardMessages } from '../messages';
import { BreakdownChart, GroupChart, RejectionChart, StatusSplitChart } from './chart-cells';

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
 * surface the whole width, so no half-empty row is left. Cards keep their own height (audit A13: `self-start`, never
 * stretched to the taller neighbour with empty glass under the content).
 */
function Row({ index, slots }: { index: number; slots: readonly (Slot | false)[] }) {
  const present = slots.filter((s): s is Slot => s !== false);
  return (
    <>
      {present.map((slot, col) => (
        <div key={slot.key} {...entranceStep('surface', { row: index, col })} className={cx('min-w-0 self-start', SPAN[present.length === 1 ? 12 : slot.span])}>
          {slot.node}
        </div>
      ))}
    </>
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
    node: <BreakdownChart title={text.categoryTitle} description={text.categoryDescription} category={text.categoryCategory} bars={kpis.byCategory} ordinal limit={limit} />,
  };

const group = (kpis: KpiSummary, span: Span): Slot | false =>
  kpis.statusByGroup.length > 0 && { key: 'group', span, node: <GroupChart kpis={kpis} /> };

const rejection = (kpis: KpiSummary, span: Span): Slot => ({ key: 'rejection', span, node: <RejectionChart kpis={kpis} /> });

const progress = (kpis: KpiSummary, span: Span): Slot => ({
  key: 'progress',
  span,
  node: <MonthlyProgressChart className="h-full" progress={kpis.monthlyProgress} description={text.progressDescription} />,
});

/**
 * By category is capped at the discipline row count beside it (then Show all), and both put the names beside the bars
 * (audit D54: one label placement per row), so the pair ends together.
 */
const categoryCap = (kpis: KpiSummary) => Math.max(4, kpis.byDiscipline.length);

/** Portfolio: R1 Projects (8) | Status split (4) · R2 Rejection (4) | Status by group (8) · R3 Discipline | Category · R4 Monthly progress. */
function PortfolioRows({ kpis, projectsPanel }: { kpis: KpiSummary; projectsPanel: ReactNode }) {
  return (
    <>
      <Row index={0} slots={[{ key: 'projects', span: 8, node: projectsPanel }, status(kpis)]} />
      <Row index={1} slots={[rejection(kpis, 4), group(kpis, 8)]} />
      <Row index={2} slots={[discipline(kpis, 6), category(kpis, 6, categoryCap(kpis))]} />
      <Row index={3} slots={[progress(kpis, 12)]} />
    </>
  );
}

const location = (kpis: KpiSummary): Slot | false =>
  kpis.byLocation2.length > 0 && {
    key: 'location',
    span: 6,
    node: <BreakdownChart title={text.locationTitle} description={text.locationDescription} category={text.locationCategory} bars={kpis.byLocation2} />,
  };

/** Project: R1 Monthly progress (8) | Status split (4) · R2 Rejection | Status by group · R3 Discipline | Building / block · R4 Category (cap 8). */
function ProjectRows({ kpis }: { kpis: KpiSummary }) {
  return (
    <>
      <Row index={0} slots={[progress(kpis, 8), status(kpis)]} />
      <Row index={1} slots={[rejection(kpis, 6), group(kpis, 6)]} />
      <Row index={2} slots={[discipline(kpis, 6), location(kpis)]} />
      <Row index={3} slots={[category(kpis, 12, 8)]} />
    </>
  );
}

interface DashboardChartsProps {
  kpis: KpiSummary;
  /** Portfolio only: the projects table that leads row 1. */
  projectsPanel?: ReactNode;
}

/**
 * The charts of a KPI summary on the asymmetric 12-column grid of v4 (6 on tablets, one column on phones). Every
 * figure is the API's; the charts only format.
 */
export function DashboardCharts({ kpis, projectsPanel }: DashboardChartsProps) {
  return (
    <section aria-labelledby="dashboard-charts" className="grid grid-cols-1 gap-5 md:grid-cols-6 xl:grid-cols-12">
      <h2 id="dashboard-charts" className="sr-only">
        {text.heading}
      </h2>
      {projectsPanel !== undefined ? <PortfolioRows kpis={kpis} projectsPanel={projectsPanel} /> : <ProjectRows kpis={kpis} />}
    </section>
  );
}
