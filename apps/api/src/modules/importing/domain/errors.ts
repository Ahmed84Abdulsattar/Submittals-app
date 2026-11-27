import { DomainError } from '@innovo/domain';

/**
 * Typed business failures of `importing` (CONTRIBUTING.md section 5). The exception filter maps each `code` to a problem
 * (DOMAIN_ERROR_PROBLEM in packages/contracts); unlisted codes are a 400.
 */

/** NOT_FOUND. */
export class SyncRunNotFoundError extends DomainError {
  readonly code = 'SYNC_RUN_NOT_FOUND';

  constructor(readonly runId: string) {
    super(`Sync run "${runId}" was not found`);
    this.name = 'SyncRunNotFoundError';
  }
}

/** NOT_FOUND. A project the caller cannot see answers like one that does not exist. */
export class ProjectNotFoundError extends DomainError {
  readonly code = 'PROJECT_NOT_FOUND';

  constructor(readonly projectRef: string) {
    super(`Project "${projectRef}" was not found`);
    this.name = 'ProjectNotFoundError';
  }
}

/** CONFLICT: only a run in NEEDS_CONFIRMATION can be confirmed or rejected. */
export class SyncRunNotHeldError extends DomainError {
  readonly code = 'SYNC_RUN_NOT_HELD';

  constructor(
    readonly status: string,
    readonly action: 'confirmed' | 'rejected',
  ) {
    super(`The run is ${status} and cannot be ${action}`);
    this.name = 'SyncRunNotHeldError';
  }
}

/** SYNC_IN_PROGRESS (409): a sync of the same project and log is running. */
export class SyncInProgressError extends DomainError {
  readonly code = 'SYNC_IN_PROGRESS';

  constructor() {
    super('A sync of this project is already running');
    this.name = 'SyncInProgressError';
  }
}

/** CONFLICT: the project has no active source file to sync. */
export class NoSourceFileError extends DomainError {
  readonly code = 'NO_SOURCE_FILE';

  constructor() {
    super('The project has no active source file to sync');
    this.name = 'NoSourceFileError';
  }
}

/** CONFLICT: the stored copy of a file version is gone (a held run cannot be applied). */
export class SourceCopyMissingError extends DomainError {
  readonly code = 'SOURCE_COPY_MISSING';

  constructor(readonly fileName: string) {
    super(`The stored copy of ${fileName} is no longer available`);
    this.name = 'SourceCopyMissingError';
  }
}

/** CONFLICT: once a project + log has switched to the unified file, legacy uploads are closed (ADR-0011). */
export class LegacyUploadRefusedError extends DomainError {
  readonly code = 'LEGACY_UPLOAD_REFUSED';

  constructor() {
    super('This project has switched to the unified file for this log; legacy uploads are closed');
    this.name = 'LegacyUploadRefusedError';
  }
}

/** VALIDATION_FAILED: the chosen legacy profile reads the other log type. */
export class LegacyProfileLogMismatchError extends DomainError {
  readonly code = 'LEGACY_PROFILE_LOG_MISMATCH';

  constructor(
    readonly profileLog: string,
    readonly requestedLog: string,
  ) {
    super(`The profile reads ${profileLog} logs, not ${requestedLog}`);
    this.name = 'LegacyProfileLogMismatchError';
  }
}

/** VALIDATION_FAILED (field logType): there is no old-format As Built log (D41); an As Built log is the unified template only. */
export class LegacyAsBuiltNotSupportedError extends DomainError {
  readonly code = 'LEGACY_AS_BUILT';

  constructor() {
    super('There is no old-format As Built log: upload the unified As Built template (sheet "AB Log"), or choose Shop Drawing or Material');
    this.name = 'LegacyAsBuiltNotSupportedError';
  }
}

/** FORBIDDEN: the caller lacks a permission that only this decision needs (legacy:switch, legacy:import). */
export class NotPermittedError extends DomainError {
  readonly code = 'NOT_PERMITTED';

  constructor(readonly permission: string) {
    super(`Missing permission ${permission}`);
    this.name = 'NotPermittedError';
  }
}

/** FORBIDDEN: an unknown Project Code creates a pending project, which only an admin may do. */
export class NewProjectNeedsAdminError extends DomainError {
  readonly code = 'NEW_PROJECT_NEEDS_ADMIN';

  constructor() {
    super('Only an admin can add a project by uploading its first log');
    this.name = 'NewProjectNeedsAdminError';
  }
}

/** NOT_FOUND: the stored upload of a MAPPING_REQUIRED answer is unknown, of another project, or older than 24 hours. */
export class LegacyUploadNotFoundError extends DomainError {
  readonly code = 'LEGACY_UPLOAD_NOT_FOUND';

  constructor(readonly uploadId: string) {
    super('That upload is no longer available; upload the file again');
    this.name = 'LegacyUploadNotFoundError';
  }
}

/** VALIDATION_FAILED (rule LEGACY_MAPPING_INVALID): the mapping names a header the file lacks, or lacks a required field. */
export class LegacyMappingInvalidError extends DomainError {
  readonly code = 'LEGACY_MAPPING_INVALID';

  constructor(
    message: string,
    readonly names: readonly string[],
  ) {
    super(message);
    this.name = 'LegacyMappingInvalidError';
  }
}

/** UPLOAD_EXPIRED (410): the analysed upload is unknown, not the caller's, or older than 24 hours (D30). */
export class UploadExpiredError extends DomainError {
  readonly code = 'UPLOAD_EXPIRED';

  constructor(readonly uploadId: string) {
    super('That upload is no longer available; upload the file again');
    this.name = 'UploadExpiredError';
  }
}

/** PROJECT_CODE_PLACEHOLDER (422): the file still carries the template's placeholder code (iXXX), which is never a project. */
export class PlaceholderProjectCodeError extends DomainError {
  readonly code = 'PROJECT_CODE_PLACEHOLDER';

  constructor(readonly projectCode: string) {
    super(`The Project Code "${projectCode}" is the template placeholder. Enter the project's real code in the file.`);
    this.name = 'PlaceholderProjectCodeError';
  }
}

/** VALIDATION_FAILED (path projectName): a new project needs a name and the file does not carry one. */
export class ProjectNameRequiredError extends DomainError {
  readonly code = 'PROJECT_NAME_REQUIRED';

  constructor() {
    super('Enter a name for the new project');
    this.name = 'ProjectNameRequiredError';
  }
}

/** IMPORT_UNDO_NOT_POSSIBLE (409). */
export class ImportUndoNotPossibleError extends DomainError {
  readonly code = 'IMPORT_UNDO_NOT_POSSIBLE';

  constructor(reason: string) {
    super(reason);
    this.name = 'ImportUndoNotPossibleError';
  }
}

/** NOT_FOUND: a review row that does not exist; nothing was decided. */
export class ReviewRowNotFoundError extends DomainError {
  readonly code = 'REVIEW_ROW_NOT_FOUND';

  constructor() {
    super('A row to review was not found');
    this.name = 'ReviewRowNotFoundError';
  }
}

/** PROJECT_ARCHIVED (409): an archived project is read-only; no file can be imported into it. */
export class ProjectArchivedError extends DomainError {
  readonly code = 'PROJECT_ARCHIVED';

  constructor(readonly projectCode: string) {
    super(`Project ${projectCode} is archived; activate it before importing.`);
    this.name = 'ProjectArchivedError';
  }
}

/** FILE_ACTION_NOT_ALLOWED (409): undo / use again is not possible for this file in its state (D32). */
export class FileActionNotAllowedError extends DomainError {
  readonly code = 'FILE_ACTION_NOT_ALLOWED';

  constructor(reason: string) {
    super(reason);
    this.name = 'FileActionNotAllowedError';
  }
}

/** FILE_NOT_DELETABLE (409): the active file, or a file whose rows are still the project's history. */
export class FileNotDeletableError extends DomainError {
  readonly code = 'FILE_NOT_DELETABLE';

  constructor(reason: string) {
    super(reason);
    this.name = 'FileNotDeletableError';
  }
}

/** NOT_FOUND: a source file of this project that does not exist. */
export class SourceFileNotFoundError extends DomainError {
  readonly code = 'SOURCE_FILE_NOT_FOUND';

  constructor(readonly fileId: string) {
    super(`Source file "${fileId}" was not found`);
    this.name = 'SourceFileNotFoundError';
  }
}

/** IMPORT_FILE_INVALID (422): the file, with the values the user chose, cannot be imported; nothing was changed. */
export class ImportFileRejectedError extends DomainError {
  readonly code = 'IMPORT_FILE_REJECTED';

  constructor(
    readonly rejectionCode: string,
    message: string,
  ) {
    super(message);
    this.name = 'ImportFileRejectedError';
  }
}

/** TOO_MANY_REQUESTS (429, Retry-After): every workbook reader is busy and the wait queue is full (security review L7). */
export class WorkbookReaderBusyError extends DomainError {
  readonly code = 'WORKBOOK_READER_BUSY';

  constructor(readonly retryAfterSeconds: number) {
    super(`The server is reading other workbooks. Try again in ${retryAfterSeconds} seconds.`);
    this.name = 'WorkbookReaderBusyError';
  }
}
