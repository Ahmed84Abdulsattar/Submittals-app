import { AUTH_ENDPOINTS } from './auth';
import { FILES_ENDPOINTS } from './files';
import { IDEAS_ENDPOINTS } from './ideas';
import { IMPORTS_ENDPOINTS } from './imports';
import { INTEGRATIONS_ENDPOINTS } from './integrations';
import { ISSUE_CATEGORIES_ENDPOINTS } from './issue-categories';
import { LESSONS_ENDPOINTS } from './lessons';
import { MONTH_REPORTS_ENDPOINTS } from './month-reports';
import { PACKAGES_ENDPOINTS } from './packages';
import { PROJECT_IMAGE_ENDPOINTS } from './project-image';
import { PROJECTS_ENDPOINTS } from './projects';
import { REGISTER_ENDPOINTS } from './register';
import { SNAPSHOTS_ENDPOINTS } from './snapshots';
import { SUBCONTRACTORS_ENDPOINTS } from './subcontractors';
import { SYNC_ENDPOINTS } from './sync';
import type { Endpoint } from './types';

export type { Endpoint, EndpointAccess } from './types';

/** Every endpoint of the API (the mock implements the same list). The OpenAPI file is generated from this table. */
export const ENDPOINTS: readonly Endpoint[] = [
  ...AUTH_ENDPOINTS,
  ...FILES_ENDPOINTS,
  ...IDEAS_ENDPOINTS,
  ...IMPORTS_ENDPOINTS,
  ...INTEGRATIONS_ENDPOINTS,
  ...ISSUE_CATEGORIES_ENDPOINTS,
  ...LESSONS_ENDPOINTS,
  ...MONTH_REPORTS_ENDPOINTS,
  ...PACKAGES_ENDPOINTS,
  ...PROJECTS_ENDPOINTS,
  ...PROJECT_IMAGE_ENDPOINTS,
  ...REGISTER_ENDPOINTS,
  ...SNAPSHOTS_ENDPOINTS,
  ...SUBCONTRACTORS_ENDPOINTS,
  ...SYNC_ENDPOINTS,
];
