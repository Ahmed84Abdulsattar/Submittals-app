import type { DomainProblemTable } from '../../../../common';

/**
 * How the domain errors of the SharePoint integration are answered (ADR-0008): state conflicts the admin resolves are
 * 409; a failed Graph request is a server-side fault (500, its message only in the log).
 */
export const SHAREPOINT_PROBLEMS: DomainProblemTable = {
  INVALID_SOURCE_REF: 'VALIDATION_FAILED',
  SOURCE_FILE_UNAVAILABLE: 'NOT_FOUND',
  // An import may not be that large: the file was not read.
  SOURCE_FILE_TOO_LARGE: 'IMPORT_FILE_INVALID',
  SHAREPOINT_DISABLED: 'CONFLICT',
  SHAREPOINT_SIGN_IN_REQUIRED: 'CONFLICT',
  SHAREPOINT_SIGN_IN_NOT_REQUIRED: 'CONFLICT',
  SHAREPOINT_TOKEN_UNREADABLE: 'CONFLICT',
  WATCHED_FOLDER_NOT_FOUND: 'CONFLICT',
  GRAPH_REQUEST_FAILED: 'INTERNAL',
};
