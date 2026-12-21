import { DomainError } from '@innovo/domain';

/**
 * Typed failures of `submittals` (CONTRIBUTING.md section 5). Rule violations of corrections themselves (field not
 * correctable, reason required, value that does not fit, wrong state) are the `@innovo/domain` errors; these are the
 * ones about finding things and about deployment / row state. The HTTP layer maps each `code` to a problem.
 */

/** The row does not exist in the project. HTTP 404. */
export class SubmittalNotFoundError extends DomainError {
  readonly code = 'SUBMITTAL_NOT_FOUND';

  constructor(readonly submittalId: string) {
    super(`Submittal "${submittalId}" was not found.`);
    this.name = 'SubmittalNotFoundError';
  }
}

/** The correction does not exist in the project. HTTP 404. */
export class CorrectionNotFoundError extends DomainError {
  readonly code = 'CORRECTION_NOT_FOUND';

  constructor(readonly correctionId: string) {
    super(`Correction "${correctionId}" was not found.`);
    this.name = 'CorrectionNotFoundError';
  }
}

/** ALLOW_LOG_EDITS is false: every correction write is refused, corrections in effect stay (ADR-0012). HTTP 403. */
export class LogEditsDisabledError extends DomainError {
  readonly code = 'LOG_EDITS_DISABLED';

  constructor() {
    super('Log corrections are switched off on this deployment.');
    this.name = 'LogEditsDisabledError';
  }
}

/** The field already has a correction in conflict: the Technical Manager resolves it first. HTTP 409. */
export class CorrectionFieldInConflictError extends DomainError {
  readonly code = 'CORRECTION_FIELD_IN_CONFLICT';

  constructor(readonly field: string) {
    super(`${field} has an open correction conflict; resolve it first.`);
    this.name = 'CorrectionFieldInConflictError';
  }
}

/** Retired legacy rows are read-only history and rows removed from the file cannot be corrected (ADR-0011/0012). HTTP 409. */
export class RowNotCorrectableError extends DomainError {
  readonly code = 'ROW_NOT_CORRECTABLE';

  constructor(readonly reason: 'RETIRED' | 'REMOVED') {
    super(
      reason === 'RETIRED'
        ? 'This legacy row is retired history and cannot be corrected.'
        : 'This row is no longer in the Excel file and cannot be corrected.',
    );
    this.name = 'RowNotCorrectableError';
  }
}

/**
 * A sync of the row's project + log is running and kept its lock past the bounded wait of a correction (ADR-0012, risk R-DB1 (database testing C1/C2)):
 * nothing was written; the Technical Manager tries again in a moment. HTTP 409 SYNC_IN_PROGRESS.
 */
export class SyncRunningError extends DomainError {
  readonly code = 'SYNC_IN_PROGRESS';

  constructor() {
    super('A sync of this log is running. Nothing was changed; try again in a moment.');
    this.name = 'SyncRunningError';
  }
}

/** The project does not exist (the edge guard answers 404 first; this covers a reader that finds none). HTTP 404. */
export class ProjectNotFoundError extends DomainError {
  readonly code = 'PROJECT_NOT_FOUND';

  constructor(readonly projectId: string) {
    super(`Project "${projectId}" was not found.`);
    this.name = 'ProjectNotFoundError';
  }
}

/**
 * The register index of some asked logs is still being built (ADR-0029 section 2: after midnight or a shared Lists change
 * with many projects, past the request's budget): nothing is answered from a stale index. HTTP 503 SERVICE_BUSY with
 * Retry-After; the worker catches up meanwhile.
 */
export class RegisterIndexBusyError extends DomainError {
  readonly code = 'REGISTER_INDEX_BUSY';

  constructor() {
    super('The register is being brought up to date. Try again in a few seconds.');
    this.name = 'RegisterIndexBusyError';
  }
}
