'use client';

import type { ProjectAdminRow } from '@innovo/contracts';
import { PageHeader } from '@innovo/ui';
import { NoAccessState } from '@/shared/feedback';
import { ReportBoundary } from '@/shared/project';
import { usePermissions } from '@/shared/session';
import { ProjectsList } from './components/projects-list';
import { useAdminProjects } from './hooks/use-projects-admin';
import { projectsMessages as m } from './messages';

/** "4 projects · 1 pending" (D54): the count, pending / archived only when any. */
function subtitleOf(items: readonly ProjectAdminRow[] | undefined): string | undefined {
  if (!items || items.length === 0) return undefined;
  const pending = items.filter((p) => p.status === 'PENDING').length;
  const archived = items.filter((p) => p.status === 'ARCHIVED').length;
  return [m.count(items.length), pending > 0 && m.pending(pending), archived > 0 && m.archived(archived)]
    .filter(Boolean)
    .join(' · ');
}

/** `/projects` (Project settings): every project with its current files, rows to review and members (D34, admins). */
export function ProjectsPage() {
  const { can, isLoading } = usePermissions();
  const allowed = can('projects:approve');
  const projects = useAdminProjects({ enabled: !isLoading && allowed });
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={m.title} subtitle={allowed ? subtitleOf(projects.data?.items) : undefined} />
      <ReportBoundary isLoading={isLoading} error={null} onRetry={() => undefined}>
        {allowed ? <ProjectsList /> : <NoAccessState title={m.noAccess.title} description={m.noAccess.description} />}
      </ReportBoundary>
    </div>
  );
}
