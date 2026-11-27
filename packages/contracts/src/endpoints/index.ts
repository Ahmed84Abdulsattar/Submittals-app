import { AUTH_ENDPOINTS } from './auth';
import { FILES_ENDPOINTS } from './files';
import { IMPORTS_ENDPOINTS } from './imports';
import { INTEGRATIONS_ENDPOINTS } from './integrations';
import { LESSONS_ENDPOINTS } from './lessons';
import { PROJECT_IMAGE_ENDPOINTS } from './project-image';
import { PROJECTS_ENDPOINTS } from './projects';
import { REGISTER_ENDPOINTS } from './register';
import { SNAPSHOTS_ENDPOINTS } from './snapshots';
import { SYNC_ENDPOINTS } from './sync';
import type { Endpoint } from './types';

export type { Endpoint, EndpointAccess } from './types';

/** Every endpoint of the API (the mock implements the same list). The OpenAPI file is generated from this table. */
export const ENDPOINTS: readonly Endpoint[] = [
  ...AUTH_ENDPOINTS,
  ...FILES_ENDPOINTS,
  ...IMPORTS_ENDPOINTS,
  ...INTEGRATIONS_ENDPOINTS,
  ...LESSONS_ENDPOINTS,
  ...PROJECTS_ENDPOINTS,
  ...PROJECT_IMAGE_ENDPOINTS,
  ...REGISTER_ENDPOINTS,
  ...SNAPSHOTS_ENDPOINTS,
  ...SYNC_ENDPOINTS,
];
