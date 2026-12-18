import { ImportAttentionSchema } from '@innovo/contracts';
import { buildUnifiedWorkbook, msSampleRows } from '@innovo/importer/fixtures';
import { UNIFIED_MS_V1 } from '@innovo/importer';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FakeGraphTenant } from '../../src/modules/integrations/sharepoint/infrastructure/graph/fake-graph.fixture';
import { SHAREPOINT_SIGN_IN, type SharePointSignIn } from '../../src/modules/integrations/sharepoint/application/ports';
import type { DeviceCodeSignIn } from '../../src/modules/integrations/sharepoint/infrastructure/graph/device-code-sign-in';
import { JOB_QUEUE } from '../../src/platform/jobs';
import type { InMemoryJobQueue } from '../../src/platform/jobs/testing';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { adminClient, type TestApp } from '../http/test-app';
import { startImportingApp } from './app';
import { UploadClient } from './uploads';
import { asSystem } from '../db/system-actor';

const header = (code: string) => ({ name: 'SP', code, client: 'C', consultant: 'K', mainContractor: 'M', reviewDaysRev0: 14, reviewDaysResubmission: 14 });
const msFile = (code: string, rows: number): Uint8Array =>
  buildUnifiedWorkbook({ profile: UNIFIED_MS_V1, header: header(code), rows: msSampleRows().slice(0, rows) });

const envFor = (tenant: FakeGraphTenant, auth: 'app' | 'delegated'): Record<string, string> => ({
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
async function pollNow(admin: UploadClient, queue: InMemoryJobQueue): Promise<void> {
  const reply = await admin.send('post', '/integrations/sharepoint/poll');
  expect(reply).toMatchObject({ status: 202, body: { status: 'accepted' } });
  await queue.drain();
}

/** SharePoint to the register: the Graph adapter on a fake tenant, the poll, the event, the job and the sync on PostgreSQL. */
describe('SharePoint sync (HTTP, PostgreSQL, fake tenant)', () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await startTestDatabase();
  });
  afterAll(async () => {
    await db?.stop();
  });
  beforeEach(async () => {
    await db.reset();
  });

  async function boot(tenant: FakeGraphTenant, auth: 'app' | 'delegated'): Promise<{ app: TestApp; admin: UploadClient; queue: InMemoryJobQueue }> {
    const app = await startImportingApp(db.url, envFor(tenant, auth), tenant.fetch);
    await adminClient(app, db.prisma);
    const admin = await UploadClient.signIn(app, 'admin@innovogroup.com');
    return { app, admin, queue: app.app.get<InMemoryJobQueue>(JOB_QUEUE) };
  }

  it('polls the watched folder, announces the file, syncs it as the system, then only what changed', async () => {
    const tenant = new FakeGraphTenant();
    const { app, admin, queue } = await boot(tenant, 'app');
    try {
      tenant.put('MS', 'i700 MS.xlsx', msFile('i700', 51), '2026-10-18T07:30:00.000Z');

      await pollNow(admin, queue);

      const project = await db.prisma.project.findFirstOrThrow({ where: { code: 'i700' } });
      expect(project.status).toBe('ACTIVE');
      expect(await db.prisma.submittalRow.count({ where: { projectId: project.id, logType: 'MS' } })).toBe(51);
      const file = await db.prisma.sourceFile.findFirstOrThrow({ where: { projectId: project.id } });
      expect(file).toMatchObject({ origin: 'SHAREPOINT', status: 'ACTIVE', path: 'Submittals/Materials/i700 MS.xlsx' });
      expect(file.lastModifiedAt.toISOString()).toBe('2026-10-18T07:30:00.000Z');
      const run = await db.prisma.syncRun.findFirstOrThrow({ where: { fileId: file.id } });
      expect(run).toMatchObject({ trigger: 'SCHEDULE', createdBy: null });

      // Nothing changed: the next poll announces nothing.
      await pollNow(admin, queue);
      expect(await db.prisma.syncRun.count({ where: { projectId: project.id } })).toBe(1);

      // A new version with 6 rows removed (under the hold threshold) is applied as changes.
      tenant.put('MS', 'i700 MS.xlsx', msFile('i700', 45), '2026-10-19T09:00:00.000Z');
      await pollNow(admin, queue);
      const runs = await db.prisma.syncRun.findMany({ where: { projectId: project.id }, orderBy: { startedAt: 'asc' } });
      expect(runs).toHaveLength(2);
      expect(runs[1]?.counts).toMatchObject({ removed: 6, new: 0 });
      expect(await db.prisma.submittalRow.count({ where: { projectId: project.id, removedAt: null } })).toBe(45);
      const files = await db.prisma.sourceFile.findMany({ where: { projectId: project.id } });
      expect(files.map((f) => f.status).sort()).toEqual(['ACTIVE', 'SUPERSEDED']);

      // The same eTag delivered again (a replayed poll) is not read twice.
      await queue.drain();
      expect(await db.prisma.syncRun.count({ where: { projectId: project.id } })).toBe(2);
    } finally {
      await app.close();
    }
  });

  it('says when a log left its folder, keeps its data, and forgets it when the file is back', async () => {
    const tenant = new FakeGraphTenant();
    const { app, admin, queue } = await boot(tenant, 'app');
    const missing = async () => ImportAttentionSchema.parse((await admin.send('get', '/imports/attention')).body);
    try {
      const id = tenant.put('MS', 'i703 MS.xlsx', msFile('i703', 51), '2026-10-18T07:30:00.000Z');
      await pollNow(admin, queue);
      expect((await admin.send('get', '/integrations/sharepoint')).body).toMatchObject({ health: 'OK' });
      expect(await missing()).toMatchObject({ missingLogs: 0, missingFiles: [] });

      tenant.move(id, null);
      await pollNow(admin, queue);
      expect(await missing()).toMatchObject({ missingLogs: 1, missingFiles: [{ fileName: 'i703 MS.xlsx', logType: 'MS', project: { code: 'i703' } }] });
      expect(await db.prisma.submittalRow.count({ where: { project: { code: 'i703' }, removedAt: null } })).toBe(51);

      tenant.move(id, 'MS');
      await pollNow(admin, queue);
      expect((await missing()).missingLogs).toBe(0);

      // Deleted, then the same file copied in again: a new item with the same bytes.
      tenant.remove(id);
      await pollNow(admin, queue);
      expect((await missing()).missingLogs).toBe(1);
      const again = tenant.put('MS', 'i703 MS copy.xlsx', msFile('i703', 51), '2026-10-18T07:30:00.000Z');
      await pollNow(admin, queue);
      expect((await missing()).missingLogs).toBe(0);
      const inUse = await db.prisma.sourceFile.findFirstOrThrow({ where: { project: { code: 'i703' }, status: 'ACTIVE' } });
      expect(inUse).toMatchObject({ sharepointItemId: again, missingSince: null });
    } finally {
      await app.close();
    }
  });

  it('shows a file that names no project to the admins until a later version can be read', async () => {
    const tenant = new FakeGraphTenant();
    const { app, admin, queue } = await boot(tenant, 'app');
    const attention = async () => ImportAttentionSchema.parse((await admin.send('get', '/imports/attention')).body);
    try {
      tenant.put('MS', 'notes.xlsx', new Uint8Array([1, 2, 3]));
      await pollNow(admin, queue);
      expect(await attention()).toMatchObject({
        unmatchedCount: 1, unmatchedFiles: [{ fileName: 'notes.xlsx', path: 'Submittals/Materials/notes.xlsx', logType: 'MS' }], failedSyncs: 0, recentFiles: [],
      });
      const template = tenant.put('MS', 'template.xlsx', msFile('iXXX', 5));
      await pollNow(admin, queue);
      expect(await attention()).toMatchObject({ unmatchedCount: 2 });
      expect(await db.prisma.project.count()).toBe(0);
      const file = await db.prisma.sourceFile.findFirstOrThrow({ where: { sharepointItemId: template } });
      expect((await admin.send('delete', `/files/${file.id}`)).body).toMatchObject({ file: null, nowInUse: null });
      expect(await attention()).toMatchObject({ unmatchedCount: 1, unmatchedFiles: [{ fileName: 'notes.xlsx' }] });
      tenant.put('MS', 'notes.xlsx', msFile('i704', 51));
      await pollNow(admin, queue);
      expect(await attention()).toMatchObject({ unmatchedCount: 0, unmatchedFiles: [] });
    } finally {
      await app.close();
    }
  });

  it('a manual sync of a SharePoint file fetches its current version again', async () => {
    const tenant = new FakeGraphTenant();
    const { app, admin, queue } = await boot(tenant, 'app');
    try {
      tenant.put('MS', 'i701 MS.xlsx', msFile('i701', 51));
      await pollNow(admin, queue);
      const project = await db.prisma.project.findFirstOrThrow({ where: { code: 'i701' } });
      tenant.put('MS', 'i701 MS.xlsx', msFile('i701', 48), '2026-10-19T10:00:00.000Z');
      const run = await admin.send('post', `/projects/${project.id}/sync`, { logType: 'MS' });
      expect(run.status).toBe(202);
      expect(run.body).toMatchObject({ trigger: 'MANUAL', counts: { removed: 3 } });
    } finally {
      await app.close();
    }
  });

  it('delegated mode: the admin starts the device-code sign-in, approves it at Microsoft, and the token is stored encrypted', async () => {
    const tenant = new FakeGraphTenant();
    const { app, admin, queue } = await boot(tenant, 'delegated');
    try {
      expect((await admin.send('get', '/integrations/sharepoint')).body).toMatchObject({
        enabled: true,
        auth: 'delegated',
        signIn: { state: 'SIGNED_OUT' },
        account: null,
        lastPollAt: null,
        health: 'SIGN_IN',
        folders: [
          { logType: 'SD', path: tenant.folderPaths.SD },
          { logType: 'MS', path: tenant.folderPaths.MS },
        ],
      });
      expect((await admin.send('post', '/integrations/sharepoint/poll')).status).toBe(202);
      await expect(queue.drain()).rejects.toMatchObject({ code: 'SHAREPOINT_SIGN_IN_REQUIRED' });

      const started = await admin.send('post', '/integrations/sharepoint/sign-in');
      expect(started.status).toBe(201);
      expect(started.body).toMatchObject({ userCode: 'ABCD1234' });
      tenant.approveDeviceCode();
      // The real poll runs on a timer inside the admin's request context; here the test drives it as the system.
      await asSystem(app.app.get<SharePointSignIn>(SHAREPOINT_SIGN_IN) as DeviceCodeSignIn).pollOnce();
      expect((await admin.send('get', '/integrations/sharepoint')).body).toMatchObject({ signIn: { state: 'SIGNED_IN' }, health: 'NEVER' });

      const stored = await db.prisma.integrationState.findUniqueOrThrow({ where: { key: 'sharepoint.delegated-token' } });
      expect(stored.value.startsWith('v1.')).toBe(true);
      expect(stored.value).not.toContain('refresh-');

      tenant.put('MS', 'i702 MS.xlsx', msFile('i702', 51));
      await pollNow(admin, queue);
      expect(await db.prisma.submittalRow.count({ where: { project: { code: 'i702' } } })).toBe(51);
    } finally {
      await app.close();
    }
  });

  it('only an admin may use the integration endpoints', async () => {
    const tenant = new FakeGraphTenant();
    const { app } = await boot(tenant, 'app');
    try {
      const anonymous = await app.client().get('/integrations/sharepoint');
      expect(anonymous.status).toBe(401);
    } finally {
      await app.close();
    }
  });
});
