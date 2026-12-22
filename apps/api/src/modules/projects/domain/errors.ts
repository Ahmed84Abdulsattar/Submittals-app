import { DomainError } from '@innovo/domain';

/** Base of the project business errors; the HTTP layer maps them by `code` (http/projects-problems.ts). */
export abstract class ProjectsError extends DomainError {}

export class ProjectNotFoundError extends ProjectsError {
  readonly code = 'PROJECT_NOT_FOUND';

  constructor(readonly projectId: string) {
    super(`Project "${projectId}" was not found.`);
    this.name = 'ProjectNotFoundError';
  }
}

/** Members must be existing users (400 on `userIds`). */
export class UnknownUsersError extends ProjectsError {
  readonly code = 'UNKNOWN_USERS';

  constructor(readonly userIds: readonly string[]) {
    super(`Unknown users: ${userIds.join(', ')}`);
    this.name = 'UnknownUsersError';
  }
}

export type InvalidProjectCodeReason = 'BLANK' | 'TOO_LONG' | 'FORMAT' | 'PLACEHOLDER';

/** The code cannot be registered (400 on `code`). */
export class InvalidProjectCodeError extends ProjectsError {
  readonly code = 'INVALID_PROJECT_CODE';

  constructor(
    readonly reason: InvalidProjectCodeReason,
    message: string,
  ) {
    super(message);
    this.name = 'InvalidProjectCodeError';
  }
}

/** Another project already has this code, whatever the case (409 CONFLICT). */
export class ProjectCodeTakenError extends ProjectsError {
  readonly code = 'PROJECT_CODE_TAKEN';

  constructor(readonly projectCode: string) {
    super(`A project with code "${projectCode}" already exists.`);
    this.name = 'ProjectCodeTakenError';
  }
}

/** Status moves between ACTIVE and ARCHIVED; nothing becomes PENDING (409 CONFLICT). */
export class ProjectStatusChangeNotAllowedError extends ProjectsError {
  readonly code = 'PROJECT_STATUS_CHANGE_NOT_ALLOWED';

  constructor(from: string, to: string) {
    super(`A ${from} project cannot be changed to ${to}.`);
    this.name = 'ProjectStatusChangeNotAllowedError';
  }
}
