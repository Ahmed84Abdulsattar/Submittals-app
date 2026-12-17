'use client';

import { useState } from 'react';
import type { LogType, ProjectAdminRow } from '@innovo/contracts';
import { Button, Card, EmptyState, ErrorState, Skeleton } from '@innovo/ui';
import { busyMessageOf } from '@/shared/api';
import { usePermissions } from '@/shared/session';
import { useAdminProjects } from '../hooks/use-projects-admin';
import { shownProjects, statusCounts, type StatusFilter } from '../lib/project-filter';
import { projectsMessages as m } from '../messages';
import { DeleteProjectDialog } from './delete-project-dialog';
import { ProjectCards, ProjectCardsSkeleton } from './project-cards';
import { ProjectsToolbar } from './projects-toolbar';

type OnDelete = ((p: ProjectAdminRow) => void) | null;

function Empty({ onClear }: { onClear?: () => void }) {
  return (
    <Card>
      {onClear ? (
        <EmptyState
          title={m.noMatch.title}
          description={m.noMatch.description}
          action={
            <Button variant="secondary" onClick={onClear}>
              {m.noMatch.clear}
            </Button>
          }
        />
      ) : (
        <EmptyState title={m.empty.title} description={m.empty.description} />
      )}
    </Card>
  );
}

/** Search, status and log above the cards; a search or another status starts again at the first cards. */
function FilteredProjects({ projects, onDelete }: { projects: readonly ProjectAdminRow[]; onDelete: OnDelete }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('ALL');
  const [log, setLog] = useState<LogType>('SD');
  const shown = shownProjects(projects, status, search);
  const filtered = search !== '' || status !== 'ALL';
  const clear = () => {
    setSearch('');
    setStatus('ALL');
  };
  return (
    <>
      <ProjectsToolbar search={search} onSearch={setSearch} status={status} counts={statusCounts(projects)} onStatus={setStatus} log={log} onLog={setLog} />
      <p role="status" className="sr-only">{filtered && m.found(shown.length)}</p>
      {shown.length === 0 ? <Empty onClear={clear} /> : <ProjectCards key={`${status}|${search}`} projects={shown} log={log} onDelete={onDelete} />}
    </>
  );
}

/** Every project (Active, Pending, Archived) as a large card (D47); a card opens the project page. */
export function ProjectsList() {
  const projects = useAdminProjects();
  const [target, setTarget] = useState<ProjectAdminRow | null>(null);
  const { can } = usePermissions();
  if (projects.isError) {
    return (
      <Card>
        <ErrorState title={m.error.title} message={busyMessageOf(projects.error)} onRetry={() => void projects.refetch()} />
      </Card>
    );
  }
  return (
    <div className="space-y-4">
      {projects.isPending && (
        <>
          <Skeleton className="h-16 w-full" />
          <ProjectCardsSkeleton />
        </>
      )}
      {projects.data?.items.length === 0 && <Empty />}
      {projects.data && projects.data.items.length > 0 && (
        <FilteredProjects projects={projects.data.items} onDelete={can('projects:delete') ? setTarget : null} />
      )}
      {target && <DeleteProjectDialog project={target} onClose={() => setTarget(null)} onDeleted={() => setTarget(null)} />}
    </div>
  );
}
