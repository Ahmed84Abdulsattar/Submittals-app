import { BUSY_RETRY_AFTER_SECONDS, type DomainProblemTable } from '../../../common';

/**
 * How the domain errors of `submittals` are answered. Rule violations of corrections themselves (field not correctable,
 * reason required, invalid value, wrong correction state) are errors of packages/domain; PROJECT_NOT_FOUND is in the
 * table of `projects`, SYNC_IN_PROGRESS in the table of `importing`. SUBMITTAL_NOT_FOUND is also raised by `files`.
 */
export const SUBMITTALS_PROBLEMS: DomainProblemTable = {
  SUBMITTAL_NOT_FOUND: 'NOT_FOUND',
  CORRECTION_NOT_FOUND: 'NOT_FOUND',
  LOG_EDITS_DISABLED: 'LOG_EDITS_DISABLED',
  CORRECTION_FIELD_IN_CONFLICT: 'CONFLICT',
  ROW_NOT_CORRECTABLE: 'CONFLICT',
  // ADR-0029: the register index is still being built; the client asks again after Retry-After, like any busy answer.
  REGISTER_INDEX_BUSY: { problem: 'SERVICE_BUSY', rule: 'SERVER_BUSY', retryAfterSeconds: BUSY_RETRY_AFTER_SECONDS },
};
