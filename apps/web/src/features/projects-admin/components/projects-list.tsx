'use client';

import { useState } from 'react';
import { LOG_TYPES, type LogType, type ProjectAdminRow } from '@innovo/contracts';
import { Card, EmptyState, ErrorState, SegmentedControl, Select } from '@innovo/ui';
import { logTypeLabel } from '@/shared/filters';
import { usePermissions } from '@/shared/session';
import { useNarrowScreen } from '../hooks/use-narrow-screen';
import { useAdminProjects } from '../hooks/use-projects-admin';
import { projectsMessages as m } from '../messages';
import { DeleteProjectDialog } from './delete-project-dialog';
import { ProjectCards } from './project-cards';
import { busyMessageOf } from '@/shared/api';

type OnDelete = ((p: ProjectAdminRow) => void) | null;

/** The log switch: Shop Drawings (default), Materials, As Built. Below 768 px a native select, so 360 px never scrolls. */
function LogSwitch({ value, onChange, narrow }: { value: LogType; onChange: (log: LogType) => void; narrow: boolean }) {
  const options = LOG_TYPES.map((t) => ({ value: t, label: logTypeLabel(t) }));
  const pick = (v: string) => {
    const log = LOG_TYPES.find((t) => t === v);
    if (log) onChange(log);
  };
  return narrow ? (
    <div className="max-w-xs">
      <Select label={m.log} options={options} value={value} onChange={(e) => pick(e.target.value)} />
    </div>
  ) : (
    <SegmentedControl label={m.log} size="sm" fit="content" options={options} value={value} onValueChange={pick} />
  );
}

/** Every project (Active, Pending, Archived) as a large card (D47); a card opens the project page. */
export function ProjectsList() {
  const narrow = useNarrowScreen();
  const projects = useAdminProjects();
  const [log, setLog] = useState<LogType>('SD');
  const [target, setTarget] = useState<ProjectAdminRow | null>(null);
  const { can } = usePermissions();
  const onDelete: OnDelete = can('projects:delete') ? setTarget : null;
  const empty = (
    <Card>
      <EmptyState title={m.empty.title} description={m.empty.description} />
    </Card>
  );
  if (projects.isError) {
    return (
      <Card>
        <ErrorState title={m.error.title} message={busyMessageOf(projects.error)} onRetry={() => void projects.refetch()} />
      </Card>
    );
  }
  return (
    <div className="space-y-4">
      <LogSwitch value={log} onChange={setLog} narrow={narrow} />
      <ProjectCards projects={projects.data?.items ?? []} log={log} loading={projects.isPending} empty={empty} onDelete={onDelete} />
      {target && <DeleteProjectDialog project={target} onClose={() => setTarget(null)} onDeleted={() => setTarget(null)} />}
    </div>
  );
}
