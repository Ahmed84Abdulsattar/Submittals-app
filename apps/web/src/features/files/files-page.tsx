'use client';

import { PageHeader, Skeleton, formatTimeZone } from '@innovo/ui';
import { usePermissions } from '@/shared/session';
import { FilesTable } from './components/files-table';
import { filesMessages as m } from './messages';

/** `/import/files`: every file ever uploaded or synced, all projects (D32). The subtitle names the zone once. */
export function FilesPage() {
  const { can, isLoading } = usePermissions();
  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (!can('sync:manage')) {
    return (
      <div className="space-y-6">
        <PageHeader title={m.title} />
        <p role="alert">{m.noAccess}</p>
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <FilesTable
        renderHeader={(total) => (
          <PageHeader title={m.title} subtitle={total === undefined ? formatTimeZone() : m.subtitle(total, formatTimeZone())} />
        )}
      />
    </div>
  );
}
