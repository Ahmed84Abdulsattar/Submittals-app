'use client';

import { useRouter } from 'next/navigation';
import type { KpiSummary } from '@innovo/contracts';
import { Reveal } from '@innovo/ui';
import {
  ReportFilterBar,
  SearchField,
  activeFilterCount,
  filterMessages,
  type FilterField,
  type ReportFilters,
  useFilterOptions,
  useProjectLogTypes,
  useProjectOptions,
  useReportFilters,
} from '@/shared/filters';
import { KpiLedger, ledgerOf } from '@/shared/kpi';
import { Refreshing } from '@/shared/navigation';
import { ReportBoundary, ScreenHeader, formatCount } from '@/shared/project';
import { MergedNames } from './components/merge/merged-names';
import { SubcontractorsTable } from './components/subcontractors-table';
import { useLeagueView, type LeagueView } from './hooks/use-league-view';
import { useSubcontractorKpis } from './hooks/use-subcontractor-kpis';
import { hasFilters, type LeagueRow } from './lib/list-view';
import { NO_SUBCONTRACTOR_KEY, figureHref, profileHref } from './lib/register-link';
import { subcontractorsMessages as text } from './messages';

/** The subcontractor is the row, so it is not a filter here. */
const FIELDS: readonly FilterField[] = ['project', 'logType', 'discipline', 'group', 'category', 'location2', 'dateRange'];

/** "Palm Court · 24 latest submittals": what is specific now (14.2); Total is the ledger's base, not a tile. */
function subtitleOf(scope: string, kpis: KpiSummary | undefined): string {
  return kpis ? `${scope} · ${text.latestCount(formatCount(kpis.tiles.total), kpis.tiles.total)}` : scope;
}

interface LeagueSectionProps {
  kpis: KpiSummary;
  rows: readonly LeagueRow[];
  projectId: string | null;
  filters: ReportFilters;
  league: LeagueView;
  onClearFilters: () => void;
}

/** The ledger over the league table; a row opens the subcontractor's page, a ledger figure the register (one project). */
function LeagueSection({ kpis, rows, projectId, filters, league, onClearFilters }: LeagueSectionProps) {
  const router = useRouter();
  const open = (row: LeagueRow) => {
    if (row.key !== NO_SUBCONTRACTOR_KEY) router.push(profileHref(row.key, filters, projectId));
  };
  return (
    <>
      <KpiLedger
        ledger={ledgerOf(kpis)}
        onOpen={projectId === null ? undefined : (target) => router.push(figureHref(projectId, filters, target))}
      />
      <Reveal>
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
          onOpen={open}
        />
      </Reveal>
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
  const logTypes = useProjectLogTypes(projectId, filters.logType, (logType) => setFilters({ logType }));
  const options = useFilterOptions(projectId === null ? projects.projects.map((p) => p.id) : [projectId], filters.logType);
  const { kpis, rows, isLoading, refreshing, error, retry } = useSubcontractorKpis(projectId, filters);
  const league = useLeagueView();
  const scope = projects.projects.find((p) => p.id === projectId)?.name ?? filterMessages.allProjects;
  const pick = (id: string) => setFilters({ projectIds: id === '' ? undefined : [id] });
  return (
    <div className="space-y-6">
      <ScreenHeader title={text.title} projectName={subtitleOf(scope, kpis)} />
      <ReportFilterBar
        filters={filters}
        options={options}
        onChange={setFilters}
        onClear={clear}
        fields={FIELDS}
        logTypes={logTypes}
        project={{ value: projectId ?? '', options: projects.options, isLoading: projects.isLoading, allLabel: filterMessages.allProjects, onChange: pick }}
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
      <MergedNames />
    </div>
  );
}
