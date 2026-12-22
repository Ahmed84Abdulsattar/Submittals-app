import type { DomainProblemTable } from './common';
import { FILES_PROBLEMS } from './modules/files';
import { IDENTITY_PROBLEMS } from './modules/identity';
import { IMPORTING_PROBLEMS } from './modules/importing';
import { SHAREPOINT_PROBLEMS } from './modules/integrations/sharepoint';
import { ISSUES_PROBLEMS } from './modules/issues';
import { LESSONS_PROBLEMS } from './modules/lessons';
import { PROJECT_ADMIN_PROBLEMS } from './modules/project-admin';
import { PROJECTS_PROBLEMS } from './modules/projects';
import { REPORTING_PROBLEMS } from './modules/reporting';
import { SUBCONTRACTORS_PROBLEMS } from './modules/subcontractors';
import { SUBMITTALS_PROBLEMS } from './modules/submittals';

/**
 * Every module's domain error table, handed to the one problem filter (typed domain errors mapped to HTTP
 * in one exception filter). The errors of packages/domain are the contracts' DOMAIN_ERROR_PROBLEM. Each code is in
 * exactly one table (domain-problems.test.ts); add a new module's table here.
 */
export const DOMAIN_PROBLEM_TABLES: readonly DomainProblemTable[] = [
  FILES_PROBLEMS,
  IDENTITY_PROBLEMS,
  IMPORTING_PROBLEMS,
  SHAREPOINT_PROBLEMS,
  ISSUES_PROBLEMS,
  LESSONS_PROBLEMS,
  PROJECT_ADMIN_PROBLEMS,
  PROJECTS_PROBLEMS,
  REPORTING_PROBLEMS,
  SUBCONTRACTORS_PROBLEMS,
  SUBMITTALS_PROBLEMS,
];
