/**
 * Typed domain errors (CONTRIBUTING.md section 5). Callers map them by `code`
 * (HTTP problem+json in the backend, error envelope in the mock API).
 */
export abstract class DomainError extends Error {
  abstract readonly code: string;
}

/** A status that the project's settings do not configure (every project lists A B C D E TR UR NS). */
export class UnknownStatusCodeError extends DomainError {
  readonly code = 'UNKNOWN_STATUS_CODE';

  constructor(readonly statusCode: string) {
    super(`Status code "${statusCode}" is not configured for this project`);
    this.name = 'UnknownStatusCodeError';
  }
}

/** A value that should be an ISO calendar date (YYYY-MM-DD) or month (YYYY-MM) is not. */
export class InvalidDateError extends DomainError {
  readonly code = 'INVALID_DATE';

  constructor(readonly value: string) {
    super(`"${value}" is not a valid ISO date`);
    this.name = 'InvalidDateError';
  }
}

/** A month can be closed only after it has ended (ADR-0010 A1). HTTP 409. */
export class MonthNotEndedError extends DomainError {
  readonly code = 'MONTH_NOT_ENDED';

  constructor(readonly month: string) {
    super(`Month ${month} has not ended yet and cannot be closed`);
    this.name = 'MonthNotEndedError';
  }
}

/** Only an ACTIVE project can close a month (a PENDING one waits for admin approval). HTTP 409. */
export class ProjectNotActiveError extends DomainError {
  readonly code = 'PROJECT_NOT_ACTIVE';

  constructor() {
    super('Approve the project before closing a month');
    this.name = 'ProjectNotActiveError';
  }
}

/** The project has no log data, so there is nothing to close. HTTP 409. */
export class NothingToCloseError extends DomainError {
  readonly code = 'NOTHING_TO_CLOSE';

  constructor(readonly month: string) {
    super(`The project has no data to close for ${month}`);
    this.name = 'NothingToCloseError';
  }
}

/** Closing a month that is already closed: re-close it with a reason instead (ADR-0010). HTTP 409. */
export class MonthAlreadyClosedError extends DomainError {
  readonly code = 'MONTH_ALREADY_CLOSED';

  constructor(readonly month: string) {
    super(`${month} is already closed; re-close it with a reason`);
    this.name = 'MonthAlreadyClosedError';
  }
}

/** Re-closing a log type whose month was never closed. HTTP 404. */
export class MonthNotClosedError extends DomainError {
  readonly code = 'MONTH_NOT_CLOSED';

  constructor(
    readonly month: string,
    readonly logType: string,
  ) {
    super(`The ${logType} log of ${month} is not closed`);
    this.name = 'MonthNotClosedError';
  }
}

/** A re-close needs a reason (ADR-0010). HTTP 400. */
export class RecloseReasonRequiredError extends DomainError {
  readonly code = 'RECLOSE_REASON_REQUIRED';

  constructor() {
    super('Closing a month again, or old months together, needs a reason');
    this.name = 'RecloseReasonRequiredError';
  }
}

/** The field is not correctable for this log type: identity, calculated or custom field (ADR-0012). HTTP 400. */
export class FieldNotCorrectableError extends DomainError {
  readonly code = 'FIELD_NOT_CORRECTABLE';

  constructor(readonly field: string) {
    super(`Field "${field}" cannot be corrected in the app`);
    this.name = 'FieldNotCorrectableError';
  }
}

/** A correction change that its current status does not allow (e.g. keep a correction that is not in conflict). HTTP 409. */
export class CorrectionStateError extends DomainError {
  readonly code = 'CORRECTION_STATE';

  constructor(
    readonly correctionId: string,
    readonly status: string,
  ) {
    super(`Correction ${correctionId} is ${status}; this change is not allowed`);
    this.name = 'CorrectionStateError';
  }
}

/** A correction needs a reason (ADR-0012). HTTP 400. */
export class CorrectionReasonRequiredError extends DomainError {
  readonly code = 'CORRECTION_REASON_REQUIRED';

  constructor() {
    super('A correction needs a reason');
    this.name = 'CorrectionReasonRequiredError';
  }
}

/** A correction that would put the Date Returned before the Date Submitted; `field` is the date being corrected. HTTP 400. */
export class ReturnedBeforeSubmittedError extends DomainError {
  readonly code = 'RETURNED_BEFORE_SUBMITTED';

  constructor(
    readonly field: 'dateSubmitted' | 'dateReturned',
    readonly dateSubmitted: string,
    readonly dateReturned: string,
  ) {
    super(`The date returned (${dateReturned}) cannot be before the date submitted (${dateSubmitted})`);
    this.name = 'ReturnedBeforeSubmittedError';
  }
}

/** The corrected value does not fit the field (not an ISO date, whole number or consultant code). HTTP 400. */
export class InvalidCorrectionValueError extends DomainError {
  readonly code = 'INVALID_CORRECTION_VALUE';

  constructor(readonly field: string) {
    super(`The corrected value is not valid for "${field}"`);
    this.name = 'InvalidCorrectionValueError';
  }
}
