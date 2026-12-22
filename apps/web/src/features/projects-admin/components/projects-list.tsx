'use client';

import { useState } from 'react';
import type { LogType, ProjectAdminRow } from '@innovo/contracts';
import { Button, EmptyState, ErrorState } from '@innovo/ui';
import { busyMessageOf } from '@/shared/api';
import { usePermissions } from '@/shared/session';
import { useAdminProjects } from '../hooks/use-projects-admin';
import { shownProjects, statusCounts, type StatusFilter } from '../lib/project-filter';
import { projectsMessages as m } from '../messages';
import { DeleteProjectDialog } from './delete-project-dialog';
import { ProjectsTable } from './projects-table';
import { ProjectsToolbar } from './projects-toolbar';

type OnDelete = ((p: ProjectAdminRow) => void) | null;

/** Nothing matches the search and status (no rings beside a table). */
function NoMatch({ onClear }: { onClear: () => void }) {
  return (
    <EmptyState
      graphic={false}
      title={m.noMatch.title}
      description={m.noMatch.description}
      action={
        <Button variant="secondary" onClick={onClear}>
          {m.noMatch.clear}
        </Button>
      }
    />
  );
}

/** Search, status and log above the table; a search or another status starts again at the first page. */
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
      <p role="status" className="sr-only">{filtered && m.found(shown.length)}</p>
      <ProjectsTable
        resetKey={`${status}|${search}`}
        projects={shown}
        log={log}
        onDelete={onDelete}
        toolbar={<ProjectsToolbar search={search} onSearch={setSearch} status={status} counts={statusCounts(projects)} onStatus={setStatus} log={log} onLog={setLog} />}
        empty={<NoMatch onClear={clear} />}
      />
    </>
  );
}

/** Every project (Active, Archived) as one sortable table; a row opens the project's settings. */
export function ProjectsList() {
  const projects = useAdminProjects();
  const [target, setTarget] = useState<ProjectAdminRow | null>(null);
  const { can } = usePermissions();
  if (projects.isError) {
    return <ErrorState title={m.error.title} message={busyMessageOf(projects.error)} onRetry={() => void projects.refetch()} />;
  }
  return (
    <div className="flex flex-col gap-4">
      {projects.isPending && <ProjectsTable projects={[]} log="SD" loading />}
      {projects.data?.items.length === 0 && <EmptyState graphic={false} title={m.empty.title} description={m.empty.description} />}
      {projects.data && projects.data.items.length > 0 && (
        <FilteredProjects projects={projects.data.items} onDelete={can('projects:delete') ? setTarget : null} />
      )}
      {target && <DeleteProjectDialog project={target} onClose={() => setTarget(null)} onDeleted={() => setTarget(null)} />}
    </div>
  );
}
