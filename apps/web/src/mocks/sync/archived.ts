import { conflict } from '../problem';
import type { StoredProject } from '../stored';

/**
 * An archived project is read-only: nothing is imported into it (commit, sync, confirm, undo, use again, delete of the
 * file in use). Same answer as the backend: 409 CONFLICT with the rule id PROJECT_ARCHIVED.
 */

export const archivedMessage = (projectCode: string): string =>
  `Project ${projectCode} is archived; activate it before importing.`;

export function refuseArchived(project: Pick<StoredProject, 'status' | 'code'>): void {
  if (project.status === 'ARCHIVED')
    throw conflict(archivedMessage(project.code), 'PROJECT_ARCHIVED');
}
