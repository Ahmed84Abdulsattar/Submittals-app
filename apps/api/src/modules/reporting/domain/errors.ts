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

/** The written month-end report is still a draft: only admins see it until it is frozen (ADR-0010 A4). */
export class MonthReportNotFrozenError extends DomainError {
  readonly code = 'MONTH_NOT_CLOSED';

  constructor(readonly month: string) {
    super(`The month-end report of ${month} is not confirmed yet`);
    this.name = 'MonthReportNotFrozenError';
  }
}
