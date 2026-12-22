import type { DomainProblemTable } from '../../../common';

/** How the domain errors of `issues` are answered (the status rules, D57, are errors of packages/domain). */
export const ISSUES_PROBLEMS: DomainProblemTable = {
  ISSUE_NOT_FOUND: 'NOT_FOUND',
  ISSUE_PROJECTS_UNKNOWN: 'VALIDATION_FAILED',
  ISSUE_SUBMITTALS_UNKNOWN: 'VALIDATION_FAILED',
};
