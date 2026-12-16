import { DomainError } from '@innovo/domain';

/** No such issue (also: an id that is not an id at all). */
export class IssueNotFoundError extends DomainError {
  readonly code = 'ISSUE_NOT_FOUND';

  constructor(readonly issueId: string) {
    super(`Issue "${issueId}" was not found`);
    this.name = 'IssueNotFoundError';
  }
}

/** A submittal that is in no log, or in a project the writer may not see (the answer does not tell which). */
export class UnknownIssueSubmittalsError extends DomainError {
  readonly code = 'ISSUE_SUBMITTALS_UNKNOWN';

  constructor() {
    super('Choose only submittals of projects that you can open.');
    this.name = 'UnknownIssueSubmittalsError';
  }
}

/** The issue names a project that does not exist or that the writer may not see (the answer does not tell which). */
export class UnknownIssueProjectsError extends DomainError {
  readonly code = 'ISSUE_PROJECTS_UNKNOWN';

  constructor() {
    super('Choose only projects that you can open.');
    this.name = 'UnknownIssueProjectsError';
  }
}
