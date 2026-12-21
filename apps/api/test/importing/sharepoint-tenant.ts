import { buildUnifiedWorkbook, msSampleRows } from '@innovo/importer/fixtures';
import { UNIFIED_MS_V1 } from '@innovo/importer';
import { expect } from 'vitest';
import type { FakeGraphTenant } from '../../src/modules/integrations/sharepoint/infrastructure/graph/fake-graph.fixture';
import { JOB_QUEUE } from '../../src/platform/jobs';
import type { InMemoryJobQueue } from '../../src/platform/jobs/testing';
import type { TestDatabase } from '../db/test-database';
import { adminClient, type TestApp } from '../http/test-app';
import { startImportingApp } from './app';
import { UploadClient } from './uploads';

/** SharePoint integration tests: an importing app on a fake Graph tenant, with the job queue drained by hand. */
export type SharePointAuth = 'app' | 'delegated';

export interface SharePointApp {
  readonly app: TestApp;
  readonly admin: UploadClient;
  readonly queue: InMemoryJobQueue;
}

const header = (code: string) => ({ name: 'SP', code, client: 'C', consultant: 'K', mainContractor: 'M', reviewDaysRev0: 14, reviewDaysResubmission: 14 });

/** A unified Material log of `code` with the first `rows` sample rows. */
export const msFile = (code: string, rows: number): Uint8Array =>
  buildUnifiedWorkbook({ profile: UNIFIED_MS_V1, header: header(code), rows: msSampleRows().slice(0, rows) });

const envFor = (tenant: FakeGraphTenant, auth: SharePointAuth): Record<string, string> => ({
  SHAREPOINT_ENABLED: 'true',
  SHAREPOINT_AUTH: auth,
  SHAREPOINT_TENANT_ID: tenant.tenantId,
  SHAREPOINT_CLIENT_ID: tenant.clientId,
  SHAREPOINT_CLIENT_SECRET: 'client-secret',
  SHAREPOINT_TOKEN_KEY: 'k'.repeat(40),
  SHAREPOINT_SITE_URL: tenant.siteUrl,
  SHAREPOINT_SD_FOLDER: tenant.folderPaths.SD,
  SHAREPOINT_MS_FOLDER: tenant.folderPaths.MS,
});

/** The poll endpoint only queues the job; draining runs the poll and the syncs it announced. */
export async function pollNow(admin: UploadClient, queue: InMemoryJobQueue): Promise<void> {
  const reply = await admin.send('post', '/integrations/sharepoint/poll');
  expect(reply).toMatchObject({ status: 202, body: { status: 'accepted' } });
  await queue.drain();
}

/** Starts the importing app against the fake tenant, signed in as the seeded admin. */
export async function bootSharePoint(db: TestDatabase, tenant: FakeGraphTenant, auth: SharePointAuth): Promise<SharePointApp> {
  const app = await startImportingApp(db.url, envFor(tenant, auth), tenant.fetch);
  await adminClient(app, db.prisma);
  const admin = await UploadClient.signIn(app, 'admin@innovogroup.com');
  return { app, admin, queue: app.app.get<InMemoryJobQueue>(JOB_QUEUE) };
}
