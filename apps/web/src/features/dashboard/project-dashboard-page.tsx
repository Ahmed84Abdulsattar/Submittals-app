'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { LogType, ProjectSummary } from '@innovo/contracts';
import { EmptyState, linkClass } from '@innovo/ui';
import { ReportFilterBar, activeFilterCount, logTypeLabel, useProjectLogTypes, useReportFilters } from '@/shared/filters';
import { pushUrl } from '@/shared/navigation';
import { ReportBoundary } from '@/shared/project';
import { DashboardLayout } from './components/dashboard-layout';
import { ProjectBanner } from './components/project-banner';
import { useProjectDashboard } from './hooks/use-project-dashboard';
import { projectCodeOf, projectHref } from './lib/project-link';
import { registerHref } from './lib/register-link';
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

/** Another project's dashboard on the same log: a new history entry written in the browser (D55). */
function openProject(next: ProjectSummary | undefined, current: string, logType: LogType): void {
  if (next && next.id !== current) pushUrl(projectHref(next.code, logType));
}

/**
 * Project dashboard `/projects/[projectCode]`: the same figures as the portfolio, for one project, one log and the page's
 * filters. Another project from the select is a new history entry written in the browser (D55): no server round trip,
 * no remount, no entrance replay; the previous figures stay dimmed until the new ones arrive.
 */
export function ProjectDashboardPage({ projectCode: routeCode }: { projectCode: string }) {
  const router = useRouter();
  const projectCode = projectCodeOf(usePathname()) ?? routeCode;
  const { filters, setFilters, clear } = useReportFilters();
  const data = useProjectDashboard(projectCode, filters);
  const { lookup, summary } = data;
  const { logType } = filters;
  const logTypes = useProjectLogTypes(summary?.id ?? null, logType, (next) => setFilters({ logType: next }));
  if (lookup.isLoading || lookup.error || !summary) {
    return (
      <ReportBoundary isLoading={lookup.isLoading} error={lookup.error} onRetry={lookup.retry}>
        <NotFound code={projectCode} />
      </ReportBoundary>
    );
  }
  const open = (id: string) => openProject(lookup.projects.find((p) => p.id === id), summary.id, logType);
  return (
    <DashboardLayout
      header={<ProjectBanner {...{ summary, logType }} project={data.project} logName={logTypeLabel(logType)} kpis={data.kpis} />}
      onClearFilters={clear}
      filterBar={({ statusKey, onClear, ...chips }) => (
        <ReportFilterBar
          filters={filters}
          options={data.options}
          onChange={setFilters}
          onClear={onClear}
          {...chips}
          project={{ value: summary.id, options: lookup.options, isLoading: lookup.isLoading, onChange: open }}
          primaryExtra={statusKey}
          logTypes={logTypes}
        />
      )}
      {...{ kpis: data.kpis, isLoading: data.isLoading, refreshing: data.refreshing, error: data.error, onRetry: data.retry }}
      filtered={activeFilterCount(filters) > 0}
      onOpenTile={(target) => router.push(registerHref(summary.id, filters, target))}
    />
  );
}
