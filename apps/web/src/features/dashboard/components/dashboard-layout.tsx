'use client';

import type { ReactNode } from 'react';
import { EmptyState, StatusKey, cx } from '@innovo/ui';
import type { KpiSummary } from '@innovo/contracts';
import { KpiLedger, LedgerSkeleton, ledgerOf, type TileTarget } from '@/shared/kpi';
import { NoProjectState, ReportBoundary } from '@/shared/project';
import { OpenRowsContext } from '../hooks/use-open-rows';
import { dashboardMessages as text } from '../messages';
import { DashboardCharts } from './dashboard-charts';
import { DashboardSkeleton } from './dashboard-skeleton';

/** What the page's filter bar gets from the layout: the Key of the status letters. */
export interface ToolbarExtras {
  statusKey: ReactNode;
}

interface DashboardLayoutProps {
  /** The page header: the portfolio title with its subtitle, or the project's title block. */
  header: ReactNode;
  /** The filter bar, one row between the header and the ledger. */
  filterBar: (extras: ToolbarExtras) => ReactNode;
  kpis: KpiSummary | undefined;
  isLoading: boolean;
  /** New figures for a filter change are on their way: the current ones stay at 60 % (14.4.5), no skeleton. */
  refreshing?: boolean;
  error: Error | null;
  onRetry: () => void;
  /** True when a filter narrows the figures: an empty result then asks to change the filters, not to import. */
  filtered: boolean;
  /** Portfolio only: the projects table that leads the chart grid. */
  projectsPanel?: ReactNode;
  /** One line under the key figures. */
  note?: ReactNode;
  /** Opens the register on the rows behind a figure or a bar. */
  onOpenTile?: (target: TileTarget) => void;
}

/** The letters in the current figures with the meaning the API sent (project data, never hard-coded). */
function keyItems(kpis: KpiSummary | undefined) {
  return (kpis?.statusDistribution ?? []).map((s) => ({ code: s.status, description: s.description }));
}

/**
 * The dashboard (docs/design/v2-direction.md 14.3): the title block, the one-row toolbar with the Key, the KPI strip,
 * then the chart grid, with the loading, error and empty states in one place. A click on a figure or a bar opens its
 * rows in the register; nothing lights up on hover.
 */
export function DashboardLayout(props: DashboardLayoutProps) {
  return (
    <OpenRowsContext value={props.onOpenTile}>
      <LayoutBody {...props} />
    </OpenRowsContext>
  );
}

function LayoutBody(props: DashboardLayoutProps) {
  const { header, filterBar, kpis, isLoading, error, onRetry, filtered, projectsPanel, onOpenTile } = props;
  const hasData = kpis !== undefined && kpis.tiles.total > 0;
  const extras: ToolbarExtras = {
    statusKey: hasData ? <StatusKey className="sm:ms-auto" label={text.keyLabel} items={keyItems(kpis)} /> : null,
  };
  const dim = cx('transition-opacity duration-(--motion-base)', props.refreshing && 'opacity-60');
  return (
    <div className="flex flex-col gap-4" aria-busy={props.refreshing || undefined}>
      {header}
      {/* The page's own filters come before the figures they change; project and log are in the scope bar. */}
      {filterBar(extras)}
      {kpis === undefined && isLoading && <LedgerSkeleton />}
      {kpis !== undefined && hasData && (
        <div className={dim}>
          <KpiLedger ledger={ledgerOf(kpis)} onOpen={onOpenTile} />
        </div>
      )}
      {hasData && props.note}
      <div className={dim}>
        <ReportBoundary isLoading={isLoading} error={error} onRetry={onRetry} skeleton={<DashboardSkeleton />}>
          {hasData ? <DashboardCharts kpis={kpis} projectsPanel={projectsPanel} /> : <NoData filtered={filtered} />}
        </ReportBoundary>
      </div>
    </div>
  );
}

function NoData({ filtered }: { filtered: boolean }) {
  if (filtered) {
    return <EmptyState title={text.emptyFilteredTitle} description={text.emptyFilteredDescription} graphic={false} />;
  }
  return <NoProjectState title={text.emptyTitle} description={text.emptyDescription} graphic={false} />;
}
