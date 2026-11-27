import { DomainError } from '@innovo/domain';

/** No such issue (also: an id that is not an id at all). */
export class IssueNotFoundError extends DomainError {
  readonly code = 'ISSUE_NOT_FOUND';

  constructor(readonly issueId: string) {
    super(`Issue "${issueId}" was not found`);
    this.name = 'IssueNotFoundError';
  }
}
