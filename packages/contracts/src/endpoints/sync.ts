import { SourceFileListSchema, SyncRunSchema } from '../sync';
import type { Endpoint } from './types';

const P = '/projects/{projectId}';

/** Sync status of a project and the decision on a held run. Logs are imported through /imports (endpoints/imports.ts). */
export const SYNC_ENDPOINTS: readonly Endpoint[] = [
  {
    method: 'get',
    path: `${P}/source-files`,
    tag: 'Sync',
    summary: 'Source files of the project',
    access: 'sync:read',
    response: SourceFileListSchema,
  },
  {
    method: 'get',
    path: `${P}/sync-runs/{runId}`,
    tag: 'Sync',
    summary: 'One sync run',
    access: 'sync:read',
    response: SyncRunSchema,
  },
  {
    method: 'post',
    path: `${P}/sync-runs/{runId}/confirm`,
    tag: 'Sync',
    summary: 'Confirm a held run',
    access: 'sync:run',
    response: SyncRunSchema,
  },
  {
    method: 'post',
    path: `${P}/sync-runs/{runId}/reject`,
    tag: 'Sync',
    summary: 'Reject a held run',
    access: 'sync:run',
    response: SyncRunSchema,
  },
];
