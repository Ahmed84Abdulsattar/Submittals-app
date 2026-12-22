import type { DomainProblemTable } from '../../../common';

/** How the domain errors of `lessons` are answered (the review rules, ADR-0022, are errors of packages/domain). */
export const LESSONS_PROBLEMS: DomainProblemTable = {
  LESSON_NOT_FOUND: 'NOT_FOUND',
};
