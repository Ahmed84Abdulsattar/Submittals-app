'use client';

import type { ProjectAdminRow } from '@innovo/contracts';
import { Menu } from '@innovo/ui';
import { deleteMessages } from '../delete-messages';
import { projectHref } from './project-cells';
import { useNavigate } from '@/shared/layout';

const d = deleteMessages.menu;

/** Open / Delete for one project; Delete opens the same dialog as the project page. */
export function ProjectRowMenu({ project, onDelete }: { project: ProjectAdminRow; onDelete: (p: ProjectAdminRow) => void }) {
  const navigate = useNavigate();
  return (
    <Menu
      label={d.label(project.name)}
      items={[
        { id: 'open', label: d.open, onSelect: () => void navigate(projectHref(project.code)) },
        { id: 'delete', label: d.delete, onSelect: () => onDelete(project) },
      ]}
      triggerClassName="ui-focus inline-grid size-11 cursor-pointer place-items-center rounded-md hover:bg-hover aria-expanded:bg-hover"
      panelClassName="w-44 rounded-lg border border-line bg-card p-1 font-medium shadow-overlay"
    />
  );
}
