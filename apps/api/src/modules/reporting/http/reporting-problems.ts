import type { DomainProblemTable } from '../../../common';

/**
 * How the domain errors of `reporting` are answered. PROJECT_NOT_FOUND (table of `projects`) and MONTH_NOT_CLOSED
 * (an error of packages/domain, also raised for a month-end report still in draft) are answered by their own tables.
 */
export const REPORTING_PROBLEMS: DomainProblemTable = {
  // GET /portfolio/subcontractors/{key}: unknown key or "(none)" (ADR-0015 C).
  SUBCONTRACTOR_NOT_FOUND: 'NOT_FOUND',
};
