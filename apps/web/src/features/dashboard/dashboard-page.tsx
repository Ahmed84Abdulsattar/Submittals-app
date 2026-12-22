'use client';

import {
  ReportFilterBar,
  activeFilterCount,
  projectFilters,
  useFilterOptions,
  useProjectOptions,
  useReportFilters,
} from '@/shared/filters';
import { figureHref } from '@/shared/kpi';
import { useNavigate } from '@/shared/layout';
import { DashboardLayout } from './components/dashboard-layout';
import { PortfolioTitle } from './components/dashboard-title';
import { ProjectRows } from './components/project-rows';
import { RecentUpdates } from './components/recent-updates';
import { usePortfolioKpis } from './hooks/use-dashboard-kpis';
import { DASHBOARD_FIELDS } from './lib/dashboard-fields';

/**
 * The All projects dashboard `/`: the KPIs of every active project for ONE log, one row per project below the strip.
 * It is All projects only: one project has its own dashboard `/projects/<code>` (ADR-0026), where the scope bar goes
 * when a project is picked. The log (Shop Drawings by default) is in the URL; logs are never combined (D40).
 */
export function DashboardPage() {
  const navigate = useNavigate();
  const { filters: urlFilters, setFilters, clear } = useReportFilters();
  // An old `/?projectIds=` link is sent on to the project's dashboard by the shell; until then, every project.
  const filters = projectFilters(urlFilters);
  const projects = useProjectOptions(true);
  const { logType } = filters;
  const options = useFilterOptions(projects.projects.map((p) => p.id), logType);
  const { kpis, isLoading, refreshing, error, retry } = usePortfolioKpis(filters);
  const rows = kpis?.byProject ?? [];
  const active = projects.isLoading ? undefined : projects.projects.filter((p) => p.status === 'ACTIVE').length;
  const filtered = activeFilterCount(filters) > 0;
  return (
    <DashboardLayout
      header={<PortfolioTitle activeProjects={active} logType={logType} kpis={kpis} />}
      filterBar={({ statusKey }) => (
        <ReportFilterBar
          filters={filters}
          options={options.data}
          optionsLoading={options.isLoading}
          onChange={setFilters}
          onClear={clear}
          fields={DASHBOARD_FIELDS}
          primaryExtra={statusKey}
        />
      )}
      kpis={kpis}
      isLoading={isLoading}
      refreshing={refreshing}
      error={error ?? projects.error}
      onRetry={error ? retry : projects.retry}
      filtered={filtered}
      note={!filtered && <RecentUpdates logType={logType} ready={kpis !== undefined} />}
      onOpenTile={(target) => void navigate(figureHref(null, filters, target))}
      projectsPanel={rows.length > 0 ? <ProjectRows rows={rows} projects={projects.projects} logType={logType} /> : undefined}
    />
  );
}
