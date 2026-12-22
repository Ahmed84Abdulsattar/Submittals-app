'use client';

import { Button, Card, EmptyState } from '@innovo/ui';
import { usePermissions } from '@/shared/session';
import { projectMessages } from './messages';
import { openProjectPicker } from './open-project-picker';
import { useNavigate } from '../layout/route-transition';

interface ProjectNeededStateProps {
  /** True once the caller can see at least one project: then one has to be chosen, else none exists yet. */
  hasProjects: boolean;
  /** What the page shows of a project ("months", "packages"), for the "Choose a project" line. */
  what: string;
  /** The first-run wording, when there is no project at all. */
  title: string;
  description: string;
}

/**
 * A page of one project (Progress, Packages) with All projects in the scope bar: it asks for a project instead of
 * silently opening another one (ADR-0026), as a card whose button opens the scope bar's project list. Without any
 * project, the first-run state.
 */
export function ProjectNeededState({ hasProjects, what, title, description }: ProjectNeededStateProps) {
  if (!hasProjects) return <NoProjectState title={title} description={description} graphic={false} />;
  return (
    <Card flush>
      <EmptyState
        title={projectMessages.chooseProjectTitle}
        description={projectMessages.chooseProjectDescription(what)}
        graphic={false}
        action={<Button onClick={() => void openProjectPicker()}>{projectMessages.openProjectList}</Button>}
      />
    </Card>
  );
}

/** First-run empty state: uploaders get a "Go to Import" button, everyone else is told to ask an administrator. */
export function NoProjectState({ title, description, graphic }: { title: string; description: string; graphic?: boolean }) {
  const { can } = usePermissions();
  const navigate = useNavigate();
  const canUpload = can('sync:run') || can('legacy:import');
  return (
    <EmptyState
      title={title}
      description={canUpload ? description : projectMessages.askAdministrator}
      graphic={graphic}
      action={canUpload ? <Button onClick={() => void navigate('/import')}>{projectMessages.goToImport}</Button> : undefined}
    />
  );
}
