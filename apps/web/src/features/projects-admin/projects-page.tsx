'use client';

import type { ProjectAdminRow } from '@innovo/contracts';
import { PageHeader, Skeleton, formatTimeZone } from '@innovo/ui';
import { usePermissions } from '@/shared/session';
import { ProjectsList } from './components/projects-list';
import { useAdminProjects } from './hooks/use-projects-admin';
import { projectsMessages as m } from './messages';

/** "4 projects · 1 pending · Times in UTC" (D54, A15): the count, pending / archived only when any, the zone once. */
function subtitleOf(items: readonly ProjectAdminRow[] | undefined): string | undefined {
  if (!items || items.length === 0) return undefined;
  const pending = items.filter((p) => p.status === 'PENDING').length;
  const archived = items.filter((p) => p.status === 'ARCHIVED').length;
  return [m.count(items.length), pending > 0 && m.pending(pending), archived > 0 && m.archived(archived), formatTimeZone()]
    .filter(Boolean)
    .join(' · ');
}

/** `/projects`: every project with its current files, rows to review and members (D34, admins). */
export function ProjectsPage() {
  const { can, isLoading } = usePermissions();
  const allowed = can('projects:approve');
  const projects = useAdminProjects({ enabled: !isLoading && allowed });
  if (isLoading) return <Skeleton className="h-64 w-full" />;
  return (
    <div className="space-y-6">
      <PageHeader title={m.title} subtitle={subtitleOf(projects.data?.items)} />
      {allowed ? <ProjectsList /> : <p role="alert">{m.noAccess}</p>}
    </div>
  );
}
