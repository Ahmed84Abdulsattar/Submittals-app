'use client';

import type { PackageBreakdown } from '@innovo/contracts';
import { Button, EmptyState, Notice, PageHeader, formatDateTime } from '@innovo/ui';
import { logTypeLabel, useProjectOrAll, useReportFilters } from '@/shared/filters';
import { Refreshing } from '@/shared/navigation';
import { ProjectNeededState, ReportBoundary } from '@/shared/project';
import { PackagesTable } from './components/packages-table';
import { usePackages } from './hooks/use-packages';
import { NOT_SET_KEY, packageRegisterHref } from './lib/package-rows';
import { packagesMessages as text } from './messages';
import { useNavigate } from '@/shared/layout';

/** Materials: the template has no Location 1 column. Said plainly, with the way to the submittals, never an empty table. */
function NoPackageColumn({ data }: { data: PackageBreakdown }) {
  const navigate = useNavigate();
  return (
    <EmptyState
      title={text.noColumnTitle(logTypeLabel(data.logType))}
      description={text.noColumn}
      graphic={false}
      action={
        <Button variant="secondary" onClick={() => void navigate(packageRegisterHref(data.projectId, data.logType))}>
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
      <p className="max-w-prose text-pretty text-xs text-fg-muted">
        {text.intro}
        {data.fileLastSavedAt !== null && ` ${text.overdueSaved(formatDateTime(data.fileLastSavedAt))}`}
      </p>
      {allBlank && (
        <Notice tone="warning" title={text.allBlankTitle}>
          {text.allBlank}
        </Notice>
      )}
      <PackagesTable data={data} />
    </div>
  );
}

/** "Tower Residences · 24 latest submittals". */
/** The count only: the scope bar above already names the project. */
function subtitleOf(data: PackageBreakdown | undefined): string | undefined {
  return data === undefined ? undefined : text.latestCount(data.totals.total);
}

/**
 * Packages `/packages` (ADR-0023): the figures of each package (Location 1) of one project and one log, in counts as in
 * Excel plus the approval rate. The packages add up to the project; a package opens the register on its submittals.
 */
export function PackagesPage() {
  // The project and log of the scope bar; with All projects the page asks for one (ADR-0026).
  const choice = useProjectOrAll();
  const { filters } = useReportFilters();
  const { projectId } = choice;
  const packages = usePackages(projectId, filters.logType);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={text.title} subtitle={projectId === null ? undefined : subtitleOf(packages.isPlaceholderData ? undefined : packages.data)} />
      <ReportBoundary
        isLoading={choice.isLoading || (projectId !== null && packages.isPending)}
        error={choice.error ?? packages.error}
        onRetry={choice.error ? choice.retry : () => void packages.refetch()}
      >
        {packages.data === undefined ? (
          <ProjectNeededState
            hasProjects={choice.projects.length > 0}
            what={text.chooseWhat}
            title={text.noProjectTitle}
            description={text.noProjectDescription}
          />
        ) : (
          <Refreshing busy={packages.isPlaceholderData}>
            <PackagesContent data={packages.data} />
          </Refreshing>
        )}
      </ReportBoundary>
    </div>
  );
}
