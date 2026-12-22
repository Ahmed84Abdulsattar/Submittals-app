import type { DomainProblemTable } from '../../../common';

/** The refusals of a photo upload point at the `file` part. */
const onFile = (problem: 'VALIDATION_FAILED' | 'PAYLOAD_TOO_LARGE' | 'UNSUPPORTED_MEDIA_TYPE' | 'IMAGE_INVALID') =>
  ({ problem, field: 'file' }) as const;

/**
 * How the domain errors of `projects` are answered. PROJECT_NOT_FOUND is listed here once for every module that looks a
 * project up (importing, reporting, submittals, project-admin). The photo refusals keep their own status (D43).
 */
export const PROJECTS_PROBLEMS: DomainProblemTable = {
  PROJECT_NOT_FOUND: 'NOT_FOUND',
  PROJECT_STATUS_CHANGE_NOT_ALLOWED: 'CONFLICT',
  PROJECT_CODE_TAKEN: 'PROJECT_CODE_TAKEN',
  INVALID_PROJECT_CODE: { problem: 'VALIDATION_FAILED', field: 'code' },
  UNKNOWN_USERS: { problem: 'VALIDATION_FAILED', field: 'userIds' },
  PROJECT_IMAGE_FILE_MISSING: onFile('VALIDATION_FAILED'),
  PROJECT_IMAGE_TOO_LARGE: onFile('PAYLOAD_TOO_LARGE'),
  PROJECT_IMAGE_TYPE_NOT_ALLOWED: onFile('UNSUPPORTED_MEDIA_TYPE'),
  PROJECT_IMAGE_UNREADABLE: onFile('IMAGE_INVALID'),
  PROJECT_IMAGE_TOO_MANY_PIXELS: onFile('IMAGE_INVALID'),
  PROJECT_IMAGE_NOT_FOUND: 'NOT_FOUND',
};
