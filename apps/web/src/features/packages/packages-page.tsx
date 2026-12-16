'use client';

import { useRouter } from 'next/navigation';
import type { PackageBreakdown, ProjectSummary } from '@innovo/contracts';
import { hasLocations } from '@innovo/domain';
import { Button, EmptyState, Reveal } from '@innovo/ui';
import { logTypeLabel, useProjectChoice, useProjectLogTypes, useReportFilters } from '@/shared/filters';
import { formatSavedAt } from '@/shared/kpi';
import { Refreshing } from '@/shared/navigation';
import { NoProjectState, ReportBoundary, ScreenHeader, formatCount } from '@/shared/project';
import { PackagesControls } from './components/packages-controls';
import { PackagesTable } from './components/packages-table';
import { usePackages } from './hooks/use-packages';
import { NOT_SET_KEY, registerHref } from './lib/package-rows';
import { packagesMessages as text } from './messages';

/** Materials: the template has no Location 1 column. Said plainly, with the way to the submittals, never an empty table. */
function NoPackageColumn({ data }: { data: PackageBreakdown }) {
  const router = useRouter();
  return (
    <EmptyState
      title={text.noColumnTitle(logTypeLabel(data.logType))}
      description={text.noColumn}
      graphic={false}
      action={
        <Button variant="secondary" onClick={() => router.push(registerHref(data.projectId, data.logType))}>
          {text.openRegister}
        </Button>
      }
    />
  );
}

function PackagesContent({ data }: { data: PackageBreakdown }) {
  if (!data.hasPackages) return <NoPackageColumn data={data} />;
  if (data.totals.total === 0) return <EmptyState title={text.emptyTitle} description={text.emptyDescription} graphic={false} />;
  const allBlank = data.packages.every((p) => p.key === NOT_SET_KEY);
  return (
    <div className="space-y-4">
      <p className="max-w-prose text-pretty text-caption text-fg-muted">
        {text.intro}
        {data.fileLastSavedAt !== null && ` ${text.overdueSaved(formatSavedAt(data.fileLastSavedAt))}`}
      </p>
      {allBlank && (
        <div role="note" className="glass-card rounded-card p-4 text-sm">
          <p className="font-semibold">{text.allBlankTitle}</p>
          <p className="text-fg-muted">{text.allBlank}</p>
        </div>
      )}
      <Reveal>
        <PackagesTable data={data} />
      </Reveal>
    </div>
  );
}

/** "Tower Residences · 24 latest submittals". */
function subtitleOf(project: string | undefined, data: PackageBreakdown | undefined): string | undefined {
  if (project === undefined || data === undefined) return project;
  return `${project} · ${text.latestCount(formatCount(data.totals.total), data.totals.total)}`;
}

/** Materials have no packages: a project with only that log is not the one to open first. */
const hasPackages = ({ logTypes }: ProjectSummary) => logTypes.some((logType) => hasLocations(logType));

/**
 * Packages `/packages` (ADR-0023): the figures of each package (Location 1) of one project and one log, in counts as in
 * Excel plus the approval rate. The packages add up to the project; a package opens the register on its submittals.
 */
export function PackagesPage() {
  const choice = useProjectChoice(hasPackages);
  const { filters, setFilters } = useReportFilters();
  const { projectId } = choice;
  const logTypes = useProjectLogTypes(projectId, filters.logType, (logType) => setFilters({ logType }));
  const packages = usePackages(projectId, filters.logType);
  const project = choice.projects.find((p) => p.id === projectId);
  return (
    <div className="space-y-6">
      <ScreenHeader title={text.title} projectName={subtitleOf(project?.name, packages.isPlaceholderData ? undefined : packages.data)} />
      <PackagesControls choice={choice} logType={filters.logType} logTypes={logTypes} onLogType={(logType) => setFilters({ logType })} />
      <ReportBoundary
        isLoading={choice.isLoading || (projectId !== null && packages.isPending)}
        error={choice.error ?? packages.error}
        onRetry={choice.error ? choice.retry : () => void packages.refetch()}
      >
        {packages.data === undefined ? (
          <NoProjectState title={text.noProjectTitle} description={text.noProjectDescription} graphic={false} />
        ) : (
          <Refreshing busy={packages.isPlaceholderData}>
            <PackagesContent data={packages.data} />
          </Refreshing>
        )}
      </ReportBoundary>
    </div>
  );
}
