'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ComponentProps } from 'react';
import { EmptyState, linkClass } from '@innovo/ui';
import { ReportFilterBar, activeFilterCount, useReportFilters } from '@/shared/filters';
import { figureHref } from '@/shared/kpi';
import { useNavigate } from '@/shared/layout';
import { projectCodeOf } from '@/shared/navigation';
import { ReportBoundary } from '@/shared/project';
import { DashboardHeroSkeleton, ProjectDashboardHero } from './components/dashboard-hero';
import { DashboardLayout } from './components/dashboard-layout';
import { ProjectTitle } from './components/dashboard-title';
import { useProjectDashboard } from './hooks/use-project-dashboard';
import { DASHBOARD_FIELDS } from './lib/dashboard-fields';
import { dashboardMessages as text } from './messages';

function NotFound({ code }: { code: string }) {
  return (
    <EmptyState
      title={text.projectNotFoundTitle}
      description={text.projectNotFoundDescription(code)}
      action={
        <Link href="/" className={linkClass}>
          {text.backToPortfolio}
        </Link>
      }
      graphic={false}
    />
  );
}

/** The project's photo banner (the settings' photo once loaded, the list's until then), then its title block. */
function Header(props: ComponentProps<typeof ProjectTitle>) {
  const { summary, project } = props;
  return (
    <>
      <ProjectDashboardHero code={summary.code} name={summary.name} image={project?.image ?? summary.image} />
      <ProjectTitle {...props} />
    </>
  );
}

/**
 * Project dashboard `/projects/[projectCode]`, the one dashboard of one project (ADR-0026): the same figures as All
 * projects, for one project, one log and the page's filters. Another project is picked in the scope bar, which writes
 * the new path in the browser (D55): no server round trip, no remount; the previous figures stay dimmed until the new
 * ones arrive. The code is read from the pathname for that reason.
 */
export function ProjectDashboardPage({ projectCode: routeCode }: { projectCode: string }) {
  const navigate = useNavigate();
  const projectCode = projectCodeOf(usePathname()) ?? routeCode;
  const { filters, setFilters, clear } = useReportFilters();
  const data = useProjectDashboard(projectCode, filters);
  const { lookup, summary } = data;
  const { logType } = filters;
  if (lookup.isLoading || lookup.error || !summary) {
    return (
      <div className="flex flex-col gap-4">
        {/* The banner's height is held while the project is looked up, so the page does not jump when it arrives. */}
        {lookup.isLoading && <DashboardHeroSkeleton />}
        <ReportBoundary isLoading={lookup.isLoading} error={lookup.error} onRetry={lookup.retry}>
          <NotFound code={projectCode} />
        </ReportBoundary>
      </div>
    );
  }
  return (
    <DashboardLayout
      header={<Header summary={summary} project={data.project} logType={logType} kpis={data.kpis} />}
      filterBar={({ statusKey }) => (
        <ReportFilterBar
          filters={filters}
          options={data.options.data}
          optionsLoading={data.options.isLoading}
          onChange={setFilters}
          onClear={clear}
          fields={DASHBOARD_FIELDS}
          primaryExtra={statusKey}
        />
      )}
      {...{ kpis: data.kpis, isLoading: data.isLoading, refreshing: data.refreshing, error: data.error, onRetry: data.retry }}
      filtered={activeFilterCount(filters) > 0}
      onOpenTile={(target) => void navigate(figureHref(summary.id, filters, target))}
    />
  );
}
