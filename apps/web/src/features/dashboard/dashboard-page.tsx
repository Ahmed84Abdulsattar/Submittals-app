'use client';

import {
  ReportFilterBar,
  activeFilterCount,
  filterMessages,
  useFilterOptions,
  useProjectLogTypes,
  useProjectOptions,
  useReportFilters,
} from '@/shared/filters';
import { figureHref } from '@/shared/kpi';
import { useRouter } from 'next/navigation';
import { DashboardLayout } from './components/dashboard-layout';
import { PortfolioBanner } from './components/portfolio-banner';
import { ProjectRows } from './components/project-rows';
import { RecentUpdates } from './components/recent-updates';
import { usePortfolioKpis } from './hooks/use-dashboard-kpis';

/**
 * Portfolio dashboard `/`: the KPIs of every active project (or the chosen one) for ONE log, one row per project below
 * the tiles. The log (Shop Drawings by default) is in the URL; logs are never combined (D40).
 */
export function DashboardPage() {
  const router = useRouter();
  const { filters, setFilters, clear } = useReportFilters();
  const projects = useProjectOptions(true);
  const selected = filters.projectIds?.[0] ?? '';
  const pick = (id: string) => setFilters({ projectIds: id === '' ? undefined : [id] });
  const { logType } = filters;
  const logTypes = useProjectLogTypes(selected || null, logType, (next) => setFilters({ logType: next }));
  const options = useFilterOptions(selected ? [selected] : projects.projects.map((p) => p.id), logType);
  const { kpis, isLoading, refreshing, error, retry } = usePortfolioKpis(filters);
  const rows = kpis?.byProject ?? [];
  const filtered = activeFilterCount(filters) > 0 || selected !== '';
  return (
    <DashboardLayout
      header={<PortfolioBanner projects={projects.projects} {...{ logType, selected, kpis }} />}
      onClearFilters={clear}
      filterBar={({ statusKey, onClear, ...chips }) => (
        <ReportFilterBar
          filters={filters}
          options={options}
          onChange={setFilters}
          onClear={onClear}
          {...chips}
          project={{ value: selected, options: projects.options, isLoading: projects.isLoading, allLabel: filterMessages.allProjects, onChange: pick }}
          primaryExtra={statusKey}
          logTypes={logTypes}
        />
      )}
      kpis={kpis}
      isLoading={isLoading}
      refreshing={refreshing}
      error={error ?? projects.error}
      onRetry={error ? retry : projects.retry}
      filtered={filtered}
      note={!filtered && <RecentUpdates logType={logType} ready={kpis !== undefined} />}
      onOpenTile={(target) => router.push(figureHref(selected || null, filters, target))}
      projectsPanel={rows.length > 0 ? <ProjectRows rows={rows} projects={projects.projects} logType={logType} /> : undefined}
    />
  );
}
