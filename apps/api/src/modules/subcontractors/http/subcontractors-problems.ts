import type { DomainProblemTable } from '../../../common';

/** How the domain errors of `subcontractors` are answered (the merge rules, ADR-0015 A2, are errors of packages/domain). */
export const SUBCONTRACTORS_PROBLEMS: DomainProblemTable = {
  SUBCONTRACTOR_MERGE_NOT_FOUND: 'NOT_FOUND',
};
