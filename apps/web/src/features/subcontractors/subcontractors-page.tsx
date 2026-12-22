'use client';

import type { KpiSummary } from '@innovo/contracts';
import { PageHeader } from '@innovo/ui';
import {
  ReportFilterBar,
  SearchField,
  activeFilterCount,
  type FilterField,
  type ReportFilters,
  useFilterOptions,
  useProjectOptions,
  useReportFilters,
} from '@/shared/filters';
import { KpiLedger, figureHref, ledgerOf } from '@/shared/kpi';
import { Refreshing } from '@/shared/navigation';
import { ReportBoundary } from '@/shared/project';
import { MergedNames } from './components/merge/merged-names';
import { SubcontractorsTable } from './components/subcontractors-table';
import { useLeagueView, type LeagueView } from './hooks/use-league-view';
import { useSubcontractorKpis } from './hooks/use-subcontractor-kpis';
import { hasFilters, type LeagueRow } from './lib/list-view';
import { rowHrefOf } from './lib/register-link';
import { subcontractorsMessages as text } from './messages';
import { useNavigate } from '@/shared/layout';

/** The subcontractor is the row, so it is not a filter here. */
const FIELDS: readonly FilterField[] = ['discipline', 'group', 'category', 'location2', 'dateRange'];

/** "24 latest submittals": Total is the ledger's base, not a tile; the project is named in the scope bar (ADR-0026). */
function subtitleOf(kpis: KpiSummary | undefined): string | undefined {
  return kpis ? text.latestCount(kpis.tiles.total) : undefined;
}

interface LeagueSectionProps {
  kpis: KpiSummary;
  rows: readonly LeagueRow[];
  projectId: string | null;
  filters: ReportFilters;
  league: LeagueView;
  onClearFilters: () => void;
}

/** The ledger over the league table; a row opens the subcontractor's page (the blank one the register), a ledger figure the register (one project). */
function LeagueSection({ kpis, rows, projectId, filters, league, onClearFilters }: LeagueSectionProps) {
  const navigate = useNavigate();
  return (
    <>
      <KpiLedger
        ledger={ledgerOf(kpis)}
        onOpen={(target) => void navigate(figureHref(projectId, filters, target))}
      />
      <SubcontractorsTable
        rows={rows}
        view={league.view}
        onViewChange={league.change}
        acrossProjects={projectId === null}
        filtered={activeFilterCount(filters) > 0 || hasFilters(league.view)}
        onClear={() => {
          league.reset();
          onClearFilters();
        }}
        onOpen={(row) => void navigate(rowHrefOf(row.key, filters, projectId))}
      />
    </>
  );
}

/**
 * Subcontractors `/subcontractors` (docs/design/v2-direction.md 14.3, D42): the KPI ledger (percentages, Approved leads)
 * and the league table of counts per subcontractor, for one log, across every project unless one is chosen. The search
 * sits in the toolbar; a row opens the subcontractor's page.
 */
export function SubcontractorsPage() {
  const { filters, setFilters, clear } = useReportFilters();
  const projects = useProjectOptions(false);
  const projectId = filters.projectIds?.[0] ?? null;
  const options = useFilterOptions(projectId === null ? projects.projects.map((p) => p.id) : [projectId], filters.logType);
  const { kpis, rows, isLoading, refreshing, error, retry } = useSubcontractorKpis(projectId, filters);
  const league = useLeagueView();
  return (
    <div className="flex flex-col gap-4">
      {/* Project and log are chosen in the scope bar (ADR-0026); merging names is an admin tool behind a header action. */}
      <PageHeader title={text.title} subtitle={subtitleOf(kpis)} actions={<MergedNames />} />
      <ReportFilterBar
        filters={filters}
        options={options.data}
        optionsLoading={options.isLoading}
        onChange={setFilters}
        onClear={clear}
        fields={FIELDS}
        search={<SearchField value={league.view.search} onSearch={league.setSearch} label={text.toolbar.search} placeholder={text.toolbar.searchPlaceholder} />}
      />
      <ReportBoundary isLoading={projects.isLoading || isLoading} error={projects.error ?? error} onRetry={projects.error ? projects.retry : retry}>
        {kpis && rows && (
          // D55: the previous project's figures stay at 60 % until the new ones arrive (no skeleton on a switch).
          <Refreshing busy={refreshing} className="space-y-6">
            <LeagueSection kpis={kpis} rows={rows} projectId={projectId} filters={filters} league={league} onClearFilters={clear} />
          </Refreshing>
        )}
      </ReportBoundary>
    </div>
  );
}
