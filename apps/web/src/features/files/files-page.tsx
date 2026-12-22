'use client';

import { PageHeader } from '@innovo/ui';
import { NoAccessState } from '@/shared/feedback';
import { TrailLink, hereCrumb, navCrumb } from '@/shared/layout';
import { ReportBoundary } from '@/shared/project';
import { usePermissions } from '@/shared/session';
import { FilesTable } from './components/files-table';
import { useUrlFileFilters } from './hooks/use-file-filters';
import { filesMessages as m } from './messages';

/** Files has no side-panel entry of its own (ADR-0026): it is opened from Import and sync, and the trail leads back. */
const TRAIL = [navCrumb('/import'), hereCrumb(m.title)];

/** `/import/files`: every file ever uploaded or synced, all projects (D32), reached from Import. */
export function FilesPage() {
  const { can, isLoading } = usePermissions();
  const filterState = useUrlFileFilters();
  if (isLoading || !can('sync:manage')) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title={m.title} breadcrumbs={TRAIL} linkComponent={TrailLink} />
        <ReportBoundary isLoading={isLoading} error={null} onRetry={() => undefined}>
          <NoAccessState title={m.noAccess.title} description={m.noAccess.description} />
        </ReportBoundary>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <FilesTable
        filterState={filterState}
        renderHeader={(total) => (
          <PageHeader
            title={m.title}
            subtitle={total === undefined ? undefined : m.subtitle(total)}
            breadcrumbs={TRAIL}
            linkComponent={TrailLink}
          />
        )}
      />
    </div>
  );
}
