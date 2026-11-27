import { DomainError } from '@innovo/domain';

/** The project does not exist (the edge already answers 404 for a path id; this covers ids the use case looks up). */
export class ReportProjectNotFoundError extends DomainError {
  readonly code = 'PROJECT_NOT_FOUND';

  constructor(readonly projectId: string) {
    super(`Project "${projectId}" was not found`);
    this.name = 'ReportProjectNotFoundError';
  }
}

/** GET /portfolio/subcontractors/{key}: no latest row of this subcontractor in scope, or the blank "(none)" (no page). */
export class SubcontractorNotFoundError extends DomainError {
  readonly code = 'SUBCONTRACTOR_NOT_FOUND';

  constructor(readonly key: string) {
    super(`Subcontractor "${key}" was not found`);
    this.name = 'SubcontractorNotFoundError';
  }
}
