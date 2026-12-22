import type { DomainProblemTable } from '../../../common';

/** How the domain errors of `project-admin` are answered (PROJECT_NOT_FOUND: the table of `projects`). */
export const PROJECT_ADMIN_PROBLEMS: DomainProblemTable = {
  // Deleting a project while one of its syncs runs (try again when it has finished).
  PROJECT_BUSY: 'PROJECT_BUSY',
};
