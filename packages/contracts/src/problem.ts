import { z } from 'zod';
import { PasswordRuleIdSchema } from './password';

/** Stable machine codes the UI branches on (docs/api/conventions.md section 4). */
export const PROBLEM_CODES = [
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'METHOD_NOT_ALLOWED',
  'CONFLICT',
  'IMPORT_FILE_INVALID',
  'LOG_EDITS_DISABLED',
  'FIELD_NOT_CORRECTABLE',
  'EMAIL_DOMAIN_NOT_ALLOWED',
  'EMAIL_TAKEN',
  'PROJECT_CODE_TAKEN',
  'INVALID_CREDENTIALS',
  'ACCOUNT_LOCKED',
  'PASSWORD_CHANGE_REQUIRED',
  'PASSWORD_TOO_WEAK',
  'SYNC_IN_PROGRESS',
  'PROJECT_BUSY',
  'PROJECT_CODE_PLACEHOLDER',
  'UPLOAD_EXPIRED',
  'IMPORT_UNDO_NOT_POSSIBLE',
  'FILE_NOT_DELETABLE',
  'FILE_ACTION_NOT_ALLOWED',
  'PAYLOAD_TOO_LARGE',
  'UNSUPPORTED_MEDIA_TYPE',
  'IMAGE_INVALID',
  'ISSUE_STATUS_TRANSITION_NOT_ALLOWED',
  'TOO_MANY_REQUESTS',
  'SERVICE_BUSY',
  'INTERNAL',
] as const;

export const ProblemCodeSchema = z.enum(PROBLEM_CODES);

export const FieldProblemSchema = z.object({
  /** Dotted path of the offending field, e.g. `reason`. */
  path: z.string(),
  message: z.string(),
  /**
   * Rule id so the UI can branch without parsing the message: a domain rule, or for `IMPORT_FILE_INVALID` the
   * file rejection code (PROJECT_CODE_MISMATCH, LEGACY_PROFILE_NOT_RECOGNISED...), or `LEGACY_UPLOAD_REFUSED` / `PROJECT_ARCHIVED` on a 409.
   */
  code: z.string().optional(),
});

/** RFC 7807 `application/problem+json` body of every non-2xx answer. */
export const ProblemDetailsSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int().min(400).max(599),
  code: ProblemCodeSchema,
  detail: z.string().optional(),
  errors: z.array(FieldProblemSchema).optional(),
  /** 422 PASSWORD_TOO_WEAK only: the password rules the new password fails (D61, password.ts). */
  failedRules: z.array(PasswordRuleIdSchema).optional(),
});

/** Why a call failed, as the UI shows it: the most specific rule id and the human sentence. */
export interface ProblemReason {
  /** `errors[0].code` when present (DUPLICATE_HEADER, PROJECT_ARCHIVED, LEGACY_UPLOAD_REFUSED...), else the problem `code`. */
  readonly code: string;
  /** `detail`, else `errors[0].message`, else the `title`: never empty. */
  readonly message: string;
}

/**
 * The reason of a problem+json answer. Every refusal of an import (analyse REFUSED, commit 4xx) must carry a `detail` the
 * user can act on ("Project Code ixxx is the template placeholder"), never a bare status (contract-tested).
 */
export function problemReason(problem: ProblemDetails): ProblemReason {
  const first = problem.errors?.[0];
  const message = [problem.detail, first?.message, problem.title].find(
    (text): text is string => text !== undefined && text.trim() !== '',
  );
  return { code: first?.code ?? problem.code, message: message ?? problem.title };
}

/** POST /api/dev/reset-demo-data (mock only). */
export const ResetDemoResponseSchema = z.object({ status: z.literal('ok') });

export type ProblemCode = z.infer<typeof ProblemCodeSchema>;
export type FieldProblem = z.infer<typeof FieldProblemSchema>;
export type ProblemDetails = z.infer<typeof ProblemDetailsSchema>;
export type ResetDemoResponse = z.infer<typeof ResetDemoResponseSchema>;

/** Human title of each problem code (the `title` of the problem+json body). Shared by the mock and the API. */
export const PROBLEM_TITLES: Readonly<Record<ProblemCode, string>> = {
  VALIDATION_FAILED: 'Request validation failed',
  UNAUTHENTICATED: 'Not signed in',
  FORBIDDEN: 'Not allowed',
  NOT_FOUND: 'Not found',
  METHOD_NOT_ALLOWED: 'Method not allowed',
  CONFLICT: 'Conflict',
  IMPORT_FILE_INVALID: 'The uploaded file cannot be imported',
  LOG_EDITS_DISABLED: 'Log corrections are switched off',
  FIELD_NOT_CORRECTABLE: 'This field cannot be corrected',
  SYNC_IN_PROGRESS: 'A sync is already running',
  PROJECT_BUSY: 'A sync of this project is running',
  PROJECT_CODE_PLACEHOLDER: 'The Project Code is still the template placeholder',
  UPLOAD_EXPIRED: 'The analysed upload has expired',
  IMPORT_UNDO_NOT_POSSIBLE: 'This import cannot be undone',
  FILE_NOT_DELETABLE: 'This file cannot be deleted',
  FILE_ACTION_NOT_ALLOWED: 'This action is not possible for this file',
  EMAIL_DOMAIN_NOT_ALLOWED: 'E-mail domain not allowed',
  EMAIL_TAKEN: 'E-mail already in use',
  PROJECT_CODE_TAKEN: 'Project code already in use',
  INVALID_CREDENTIALS: 'Wrong e-mail or password',
  ACCOUNT_LOCKED: 'Account locked',
  PASSWORD_CHANGE_REQUIRED: 'Password change required',
  PASSWORD_TOO_WEAK: 'The password is too weak',
  PAYLOAD_TOO_LARGE: 'The file is too large',
  UNSUPPORTED_MEDIA_TYPE: 'This file type is not accepted',
  IMAGE_INVALID: 'The image cannot be used',
  ISSUE_STATUS_TRANSITION_NOT_ALLOWED: 'This status change is not allowed',
  TOO_MANY_REQUESTS: 'Too many attempts',
  SERVICE_BUSY: 'The server is busy',
  INTERNAL: 'Unexpected error',
};

/** HTTP status of each problem code. */
export const PROBLEM_STATUS: Readonly<Record<ProblemCode, number>> = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  METHOD_NOT_ALLOWED: 405,
  CONFLICT: 409,
  IMPORT_FILE_INVALID: 422,
  LOG_EDITS_DISABLED: 403,
  FIELD_NOT_CORRECTABLE: 400,
  SYNC_IN_PROGRESS: 409,
  PROJECT_BUSY: 409,
  PROJECT_CODE_PLACEHOLDER: 422,
  UPLOAD_EXPIRED: 410,
  IMPORT_UNDO_NOT_POSSIBLE: 409,
  FILE_NOT_DELETABLE: 409,
  FILE_ACTION_NOT_ALLOWED: 409,
  EMAIL_DOMAIN_NOT_ALLOWED: 400,
  EMAIL_TAKEN: 409,
  PROJECT_CODE_TAKEN: 409,
  INVALID_CREDENTIALS: 401,
  ACCOUNT_LOCKED: 423,
  PASSWORD_CHANGE_REQUIRED: 403,
  /** The new password fails the password rule (D61); `failedRules` lists which. */
  PASSWORD_TOO_WEAK: 422,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  IMAGE_INVALID: 422,
  ISSUE_STATUS_TRANSITION_NOT_ALLOWED: 422,
  /** Sign-in rate limit per client address (D58); the answer carries Retry-After in seconds. */
  TOO_MANY_REQUESTS: 429,
  /**
   * D68: a capacity guard refused (the heavy portfolio routes are full, or no database connection came free in time);
   * the answer carries Retry-After in seconds. Not the client's fault: try again in a moment.
   */
  SERVICE_BUSY: 503,
  INTERNAL: 500,
};

/**
 * Domain error `code` (packages/domain errors.ts) to the problem it is shown as. A domain error not listed is a rule
 * violation: 400 VALIDATION_FAILED.
 */
export const DOMAIN_ERROR_PROBLEM: Readonly<Record<string, ProblemCode>> = {
  FIELD_NOT_CORRECTABLE: 'FIELD_NOT_CORRECTABLE',
  CORRECTION_STATE: 'CONFLICT',
  MONTH_NOT_ENDED: 'CONFLICT',
  // GET /portfolio/subcontractors/{key}: unknown key or "(none)" (ADR-0015 C).
  SUBCONTRACTOR_NOT_FOUND: 'NOT_FOUND',
  // ADR-0015 A2: two names that already count as one; a merge another merge is in the way of; an undone merge.
  SUBCONTRACTOR_MERGE_INVALID: 'VALIDATION_FAILED',
  SUBCONTRACTOR_MERGE_CONFLICT: 'CONFLICT',
  SUBCONTRACTOR_MERGE_NOT_FOUND: 'NOT_FOUND',
  PROJECT_NOT_ACTIVE: 'CONFLICT',
  // Importing into an archived (read-only) project.
  PROJECT_ARCHIVED: 'CONFLICT',
  NOTHING_TO_CLOSE: 'CONFLICT',
  MONTH_ALREADY_CLOSED: 'CONFLICT',
  MONTH_NOT_CLOSED: 'NOT_FOUND',
  ISSUE_NOT_FOUND: 'NOT_FOUND',
  ISSUE_PROJECTS_UNKNOWN: 'VALIDATION_FAILED',
  ISSUE_SUBMITTALS_UNKNOWN: 'VALIDATION_FAILED',
  LESSON_NOT_FOUND: 'NOT_FOUND',
  // ADR-0022: e.g. editing an approved (locked) lesson, or approving one that is not waiting for review.
  LESSON_REVIEW_STATE: 'CONFLICT',
  // ADR-0022: editing or submitting someone else's lesson, withdrawing someone else's proposed change.
  LESSON_NOT_YOURS: 'FORBIDDEN',
  // ADR-0021: editing or deleting an idea that has left New (author), or that belongs to someone else.
  IDEA_NOT_FOUND: 'NOT_FOUND',
  IDEA_COMMENT_NOT_FOUND: 'NOT_FOUND',
  IDEA_LOCKED: 'CONFLICT',
  IDEA_NOT_YOURS: 'FORBIDDEN',
  // D57: e.g. Open -> Reopened (allowed: Open -> Closed, Closed -> Reopened, Reopened -> Closed).
  ISSUE_STATUS_TRANSITION_NOT_ALLOWED: 'ISSUE_STATUS_TRANSITION_NOT_ALLOWED',
  // SharePoint connection (ADR-0008): state conflicts the admin resolves; faults of the remote side or the server's setup are 500.
  INVALID_SOURCE_REF: 'VALIDATION_FAILED',
  SOURCE_FILE_UNAVAILABLE: 'NOT_FOUND',
  SHAREPOINT_DISABLED: 'CONFLICT',
  SHAREPOINT_SIGN_IN_REQUIRED: 'CONFLICT',
  SHAREPOINT_SIGN_IN_NOT_REQUIRED: 'CONFLICT',
  SHAREPOINT_TOKEN_UNREADABLE: 'CONFLICT',
  GRAPH_REQUEST_FAILED: 'INTERNAL',
  WATCHED_FOLDER_NOT_FOUND: 'INTERNAL',
  PROJECT_NOT_FOUND: 'NOT_FOUND',
  // Deleting a project while one of its syncs runs (try again when it has finished).
  PROJECT_BUSY: 'PROJECT_BUSY',
  PROJECT_CODE_TAKEN: 'PROJECT_CODE_TAKEN',
  FILE_ACTION_NOT_ALLOWED: 'FILE_ACTION_NOT_ALLOWED',
  RECLOSE_REASON_REQUIRED: 'VALIDATION_FAILED',
  // Project photo (D43, project-image.ts): the upload refusals keep their own HTTP status.
  PROJECT_IMAGE_FILE_MISSING: 'VALIDATION_FAILED',
  PROJECT_IMAGE_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  PROJECT_IMAGE_TYPE_NOT_ALLOWED: 'UNSUPPORTED_MEDIA_TYPE',
  PROJECT_IMAGE_UNREADABLE: 'IMAGE_INVALID',
  PROJECT_IMAGE_TOO_MANY_PIXELS: 'IMAGE_INVALID',
  PROJECT_IMAGE_NOT_FOUND: 'NOT_FOUND',
  // A status the project's settings lack is a configuration fault, not a bad request.
  UNKNOWN_STATUS_CODE: 'INTERNAL',
};
