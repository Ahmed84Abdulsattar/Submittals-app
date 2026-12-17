'use client';

import Link from 'next/link';
import { Icon, PageHeader, Skeleton, cx, formatTimeZone, linkClass } from '@innovo/ui';
import { usePermissions } from '@/shared/session';
import { FilesTable } from './components/files-table';
import { useUrlFileFilters } from './hooks/use-file-filters';
import { filesMessages as m } from './messages';

/** `/import/files`: every file ever uploaded or synced, all projects (D32), reached from Import. The subtitle names the zone once. */
export function FilesPage() {
  const { can, isLoading } = usePermissions();
  const filterState = useUrlFileFilters();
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
      {/* Files has no side-panel entry of its own (ADR-0026): it is opened from Import, and this leads back. */}
      <Link href="/import" className={cx(linkClass, 'self-start before:hidden')}>
        <Icon name="chevron-left" size={16} className="ui-nudge-start" />
        {m.backToImport}
      </Link>
      <FilesTable
        filterState={filterState}
        renderHeader={(total) => (
          <PageHeader title={m.title} subtitle={total === undefined ? formatTimeZone() : m.subtitle(total, formatTimeZone())} />
        )}
      />
    </div>
  );
}
