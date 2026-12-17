'use client';

import type { ReactNode } from 'react';
import { EmptyState, StatusKey, StatusLensProvider, cx, type FilterChip } from '@innovo/ui';
import type { KpiSummary } from '@innovo/contracts';
import { KpiLedger, LedgerSkeleton, ledgerOf, type TileTarget } from '@/shared/kpi';
import { NoProjectState, ReportBoundary } from '@/shared/project';
import { LENS_CHIP_ID, useLens } from '../hooks/use-lens';
import { OpenRowsContext } from '../hooks/use-open-rows';
import { dashboardMessages as text } from '../messages';
import { DashboardCharts } from './dashboard-charts';
import { DashboardSkeleton } from './dashboard-skeleton';

/** What the page's filter bar gets from the layout: the Key pill and the pinned status lens as a chip. */
export interface ToolbarExtras {
  statusKey: ReactNode;
  extraChips: readonly FilterChip[];
  onRemoveExtra: (id: string) => void;
  /** Clears the filters and releases the lens (the bar's "Clear all"). */
  onClear: () => void;
}

interface DashboardLayoutProps {
  /** The page header: the portfolio title with its subtitle, or the project's title block. */
  header: ReactNode;
  /** The filter bar, one row between the header and the ledger. */
  filterBar: (extras: ToolbarExtras) => ReactNode;
  /** Clears the page's filters (the lens is released by the layout). */
  onClearFilters: () => void;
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
 * The v4 dashboard (docs/design/v2-direction.md 14.3): header, the one-row toolbar with the Key, the asymmetric KPI
 * ledger, then the chart grid R1-R4, with the loading, error and empty states in one place. Hovering a figure's letters
 * lights the status lens; a click pins it as a chip in the toolbar (Esc or its x releases it).
 */
export function DashboardLayout(props: DashboardLayoutProps) {
  return (
    <StatusLensProvider>
      <OpenRowsContext value={props.onOpenTile}>
        <LayoutBody {...props} />
      </OpenRowsContext>
    </StatusLensProvider>
  );
}

function LayoutBody(props: DashboardLayoutProps) {
  const { header, filterBar, kpis, isLoading, error, onRetry, filtered, projectsPanel, onOpenTile } = props;
  const lens = useLens();
  const hasData = kpis !== undefined && kpis.tiles.total > 0;
  const extras: ToolbarExtras = {
    statusKey: hasData ? <StatusKey className="rounded-full bg-hover sm:ms-auto" label={text.keyLabel} items={keyItems(kpis)} /> : null,
    extraChips: lens.chips,
    onRemoveExtra: (id) => id === LENS_CHIP_ID && lens.unpin(),
    onClear: () => {
      lens.unpin();
      props.onClearFilters();
    },
  };
  const dim = cx('transition-opacity duration-(--motion-base)', props.refreshing && 'opacity-60');
  return (
    <div data-lens={lens.lens?.join(' ')} aria-busy={props.refreshing || undefined}>
      {header}
      {/* The controls come before the figures they change (project, log and dates were under the tiles). */}
      {filterBar(extras)}
      {kpis === undefined && isLoading && (
        <div className="mt-4">
          <LedgerSkeleton />
        </div>
      )}
      {kpis !== undefined && hasData && (
        <div className={cx('mt-4', dim)}>
          <KpiLedger ledger={ledgerOf(kpis)} lens={lens.lens} onLens={lens.hover} onPin={lens.pin} onOpen={onOpenTile} />
        </div>
      )}
      {hasData && props.note}
      <div className={cx('mt-5', dim)}>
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
