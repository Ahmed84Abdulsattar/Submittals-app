import type { ReportingApi } from './client/reporting-api';
import type { RegisterApi } from './client/register-api';
import type { ProjectsApi, SessionApi } from './client/session-api';
import type { FilesApi, SyncApi } from './client/sync-api';

export type { ReportingApi } from './client/reporting-api';
export type { RegisterApi } from './client/register-api';
export type { ProjectsApi, SessionApi } from './client/session-api';
export type { FilesApi, SyncApi, UploadOptions } from './client/sync-api';

/**
 * Everything the web app can ask the API: one method per endpoint (docs/api/contracts-v2-impact.md section 3).
 * Request/response types come only from @innovo/contracts.
 * Implementation: HttpApiClient; the tests give their own objects.
 * Screens never use this directly: they call the typed hooks of their feature, which call this.
 */
export interface ApiClient
  extends SessionApi, ProjectsApi, RegisterApi, SyncApi, ReportingApi, FilesApi {}
