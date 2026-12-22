import { BUSY_RETRY_AFTER_SECONDS, type DomainProblemTable } from '../../../common';
import { ImportFileRejectedError, WorkbookReaderBusyError } from '../domain/errors';

/**
 * How the domain errors of `importing` are answered. PROJECT_NOT_FOUND is answered by the table of `projects`.
 * A rejected file names the reason the importer gave (NOT_XLSX, TOO_LARGE...) on the `file` part.
 */
export const IMPORTING_PROBLEMS: DomainProblemTable = {
  SYNC_RUN_NOT_FOUND: 'NOT_FOUND',
  SYNC_RUN_NOT_HELD: 'CONFLICT',
  SYNC_IN_PROGRESS: 'SYNC_IN_PROGRESS',
  SOURCE_COPY_MISSING: 'CONFLICT',
  LEGACY_UPLOAD_REFUSED: 'CONFLICT',
  LEGACY_PROFILE_LOG_MISMATCH: { problem: 'VALIDATION_FAILED', field: 'logType' },
  LEGACY_AS_BUILT: { problem: 'VALIDATION_FAILED', field: 'logType' },
  LEGACY_MAPPING_INVALID: { problem: 'VALIDATION_FAILED', field: 'columns' },
  PROJECT_NAME_REQUIRED: { problem: 'VALIDATION_FAILED', field: 'projectName' },
  NOT_PERMITTED: 'FORBIDDEN',
  NEW_PROJECT_NEEDS_ADMIN: 'FORBIDDEN',
  UPLOAD_EXPIRED: 'UPLOAD_EXPIRED',
  PROJECT_CODE_PLACEHOLDER: 'PROJECT_CODE_PLACEHOLDER',
  IMPORT_UNDO_NOT_POSSIBLE: 'IMPORT_UNDO_NOT_POSSIBLE',
  FILE_NOT_DELETABLE: 'FILE_NOT_DELETABLE',
  FILE_ACTION_NOT_ALLOWED: 'FILE_ACTION_NOT_ALLOWED',
  // Importing into an archived (read-only) project.
  PROJECT_ARCHIVED: 'CONFLICT',
  REVIEW_ROW_NOT_FOUND: 'NOT_FOUND',
  SOURCE_FILE_NOT_FOUND: 'NOT_FOUND',
  IMPORT_FILE_REJECTED: {
    problem: 'IMPORT_FILE_INVALID',
    field: 'file',
    rule: (error) => (error instanceof ImportFileRejectedError ? error.rejectionCode : error.code),
  },
  // Every workbook reader thread is busy and the queue is full; Retry-After says when to try again.
  WORKBOOK_READER_BUSY: {
    problem: 'TOO_MANY_REQUESTS',
    retryAfterSeconds: (error) => (error instanceof WorkbookReaderBusyError ? error.retryAfterSeconds : BUSY_RETRY_AFTER_SECONDS),
  },
  // The process is stopping (a deploy): the next instance answers the same request.
  WORKBOOK_READER_STOPPED: { problem: 'SERVICE_BUSY', retryAfterSeconds: BUSY_RETRY_AFTER_SECONDS },
};
