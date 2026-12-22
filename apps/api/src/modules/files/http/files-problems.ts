import type { DomainProblemTable } from '../../../common';
import { AttachmentContentRefusedError } from '../domain/errors';

/** The refusals of the upload itself point at the `file` part. */
const ON_FILE = { problem: 'VALIDATION_FAILED', field: 'file' } as const;

/**
 * How the domain errors of `files` are answered (SUBMITTAL_NOT_FOUND, the row an attachment hangs off, is answered by
 * the table of `submittals`). A content refusal names its reason (CONTENT_MISMATCH, MACRO_ENABLED...).
 */
export const FILES_PROBLEMS: DomainProblemTable = {
  ATTACHMENT_NOT_FOUND: 'NOT_FOUND',
  ATTACHMENT_DELETE_NOT_ALLOWED: 'FORBIDDEN',
  ATTACHMENT_FILE_MISSING: ON_FILE,
  ATTACHMENT_TYPE_NOT_ALLOWED: ON_FILE,
  ATTACHMENT_TOO_LARGE: ON_FILE,
  // The bytes are not the type of the name, carry macros or are not plain text.
  ATTACHMENT_CONTENT_REFUSED: {
    problem: 'UNSUPPORTED_MEDIA_TYPE',
    field: 'file',
    rule: (error) => (error instanceof AttachmentContentRefusedError ? error.reason : error.code),
  },
  // The optional malware scan (owner decision 21 Dec 2026): an infected upload, a file not found clean, no scanner.
  ATTACHMENT_INFECTED: { problem: 'UNSUPPORTED_MEDIA_TYPE', field: 'file', rule: () => 'MALWARE_FOUND' },
  ATTACHMENT_NOT_CLEAN: 'FORBIDDEN',
  MALWARE_SCAN_UNAVAILABLE: { problem: 'SERVICE_BUSY', retryAfterSeconds: 60 },
};
