import { DomainError } from '@innovo/domain';

/** Base of the project-admin business errors; the HTTP layer maps them by `code` (http/project-admin-problems.ts). */
export abstract class ProjectAdminError extends DomainError {}

export class ProjectToDeleteNotFoundError extends ProjectAdminError {
  readonly code = 'PROJECT_NOT_FOUND';

  constructor(readonly projectId: string) {
    super(`Project "${projectId}" was not found.`);
    this.name = 'ProjectToDeleteNotFoundError';
  }
}

/** A sync of the project is running: deleting now would race it (409 PROJECT_BUSY). */
export class ProjectBusyError extends ProjectAdminError {
  readonly code = 'PROJECT_BUSY';

  constructor(readonly projectCode: string) {
    super(`A sync of project "${projectCode}" is running. Try again when it has finished.`);
    this.name = 'ProjectBusyError';
  }
}
