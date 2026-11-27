'use client';

import { useRouter } from 'next/navigation';
import type { ProjectAdminRow } from '@innovo/contracts';
import { deleteMessages } from '../delete-messages';
import { projectHref } from './project-cells';
import { RowMenu } from './row-menu';

const d = deleteMessages.menu;

/** Open / Delete for one project; Delete opens the same dialog as the project page. */
export function ProjectRowMenu({ project, onDelete }: { project: ProjectAdminRow; onDelete: (p: ProjectAdminRow) => void }) {
  const router = useRouter();
  return (
    <RowMenu
      label={d.label(project.name)}
      items={[
        { label: d.open, onSelect: () => router.push(projectHref(project.code)) },
        { label: d.delete, onSelect: () => onDelete(project) },
      ]}
    />
  );
}
