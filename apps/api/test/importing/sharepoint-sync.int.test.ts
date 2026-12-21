import { ImportAttentionSchema } from '@innovo/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FakeGraphTenant } from '../../src/modules/integrations/sharepoint/infrastructure/graph/fake-graph.fixture';
import { SHAREPOINT_SIGN_IN, type SharePointSignIn } from '../../src/modules/integrations/sharepoint/application/ports';
import type { DeviceCodeSignIn } from '../../src/modules/integrations/sharepoint/infrastructure/graph/device-code-sign-in';
import { FILE_REPOSITORY, type FileRepository } from '../../src/modules/importing/application/ports';
import { SyncSharePointFile } from '../../src/modules/importing/application/sync-share-point-file.use-case';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { bootSharePoint, msFile, pollNow, type SharePointApp, type SharePointAuth } from './sharepoint-tenant';
import { asSystem } from '../db/system-actor';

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

  const boot = (tenant: FakeGraphTenant, auth: SharePointAuth): Promise<SharePointApp> => bootSharePoint(db, tenant, auth);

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

  it('a complete listing marks the known items not in it; never a listed one, an upload without item id or a file written later', async () => {
    const tenant = new FakeGraphTenant();
    const { app, admin, queue } = await boot(tenant, 'app');
    const files = asSystem(app.app.get<FileRepository>(FILE_REPOSITORY));
    const file = (data: { sharepointItemId: string | null; missingSince?: Date }) =>
      db.prisma.sourceFile.create({ data: { logType: 'MS', origin: data.sharepointItemId === null ? 'UPLOAD' : 'SHAREPOINT', path: 'p', fileName: 'f.xlsx', lastModifiedAt: new Date(), status: 'REJECTED', ...data } });
    const pause = () => new Promise((resolve) => setTimeout(resolve, 20));
    try {
      const [listed, gone] = [tenant.put('MS', 'i705 MS.xlsx', msFile('i705', 5)), tenant.put('MS', 'i706 MS.xlsx', msFile('i706', 5))];
      await pollNow(admin, queue);
      const earlier = new Date('2026-12-01T00:00:00.000Z');
      const [missing, upload] = [await file({ sharepointItemId: 'gone-before', missingSince: earlier }), await file({ sharepointItemId: null })];
      await pause();
      const listedAt = new Date();
      await pause();
      const late = await file({ sharepointItemId: 'read-after-the-listing' });
      const at = new Date('2026-12-18T08:00:00.000Z');
      await files.markGoneExcept([listed, 'not-known'], listedAt, at);
      const since = async (id: string) => (await db.prisma.sourceFile.findUniqueOrThrow({ where: { id } })).missingSince?.toISOString() ?? null;
      const ofItem = async (itemId: string) => (await db.prisma.sourceFile.findFirstOrThrow({ where: { sharepointItemId: itemId } })).id;
      expect(await since(await ofItem(listed))).toBeNull();
      expect(await since(await ofItem(gone))).toBe(at.toISOString());
      expect([await since(missing.id), await since(upload.id), await since(late.id)]).toEqual([earlier.toISOString(), null, null]);
    } finally {
      await app.close();
    }
  });

  it('a log deleted while the change link was expired is shown as missing after the listing', async () => {
    const tenant = new FakeGraphTenant();
    const { app, admin, queue } = await boot(tenant, 'app');
    try {
      const id = tenant.put('MS', 'i708 MS.xlsx', msFile('i708', 5));
      await pollNow(admin, queue);
      tenant.remove(id);
      tenant.expireDeltaLinks();
      await pollNow(admin, queue);
      const body = ImportAttentionSchema.parse((await admin.send('get', '/imports/attention')).body);
      expect(body).toMatchObject({ missingLogs: 1, missingFiles: [{ fileName: 'i708 MS.xlsx', project: { code: 'i708' } }] });
    } finally {
      await app.close();
    }
  });

  it('a version that keeps failing keeps one file and one FAILED run; a later success makes a new ACTIVE file', async () => {
    const tenant = new FakeGraphTenant();
    const { app, admin, queue } = await boot(tenant, 'app');
    const sharePointFile = asSystem(app.app.get(SyncSharePointFile));
    try {
      tenant.put('MS', 'i709 MS.xlsx', msFile('i709', 5));
      await pollNow(admin, queue);
      await db.prisma.project.update({ where: { code: 'i709' }, data: { status: 'ARCHIVED' } });
      tenant.put('MS', 'i709 MS.xlsx', msFile('i709', 6)); // one row more: no hold once the project is active again
      await expect(pollNow(admin, queue)).rejects.toMatchObject({ code: 'PROJECT_ARCHIVED' });
      const failed = await db.prisma.sourceFile.findFirstOrThrow({ where: { project: { code: 'i709' }, status: 'REJECTED' } });
      const version = {
        sourceFileRef: `sp:${failed.sharepointItemId ?? ''}`, logType: 'MS' as const, eTag: failed.eTag ?? '', fileName: 'i709 MS.xlsx',
        folderPath: tenant.folderPaths.MS, lastModifiedAt: failed.lastModifiedAt.toISOString(), sizeBytes: null,
      };
      for (let retry = 0; retry < 2; retry += 1) await expect(sharePointFile.execute(version, true)).rejects.toMatchObject({ code: 'PROJECT_ARCHIVED' });
      const ofVersion = { sharepointItemId: failed.sharepointItemId, eTag: failed.eTag };
      expect(await db.prisma.sourceFile.findMany({ where: ofVersion, select: { id: true, status: true } })).toEqual([{ id: failed.id, status: 'REJECTED' }]);
      expect(await db.prisma.syncRun.findMany({ where: { fileId: failed.id }, select: { status: true } })).toEqual([{ status: 'FAILED' }]);

      await db.prisma.project.update({ where: { code: 'i709' }, data: { status: 'ACTIVE' } });
      expect(await sharePointFile.execute(version, true)).toBe('applied');
      const read = await db.prisma.sourceFile.findMany({ where: ofVersion, orderBy: { createdAt: 'asc' }, select: { id: true, status: true } });
      expect(read.map((f) => f.status)).toEqual(['REJECTED', 'ACTIVE']);
      expect(read[0]?.id).toBe(failed.id);
      expect(await sharePointFile.execute(version, true)).toBe('already-read');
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

  // Moved from sync-acceptance (18 Dec 2026): an own upload is never held (D30), so the hold comes from SharePoint.
  it('holds a version that drops most rows, applies nothing, and applies it only after a confirmation', async () => {
    const tenant = new FakeGraphTenant();
    const { app, admin, queue } = await boot(tenant, 'app');
    try {
      tenant.put('MS', 'i701 MS.xlsx', msFile('i701', 51));
      await pollNow(admin, queue);
      const { id } = await db.prisma.project.findFirstOrThrow({ where: { code: 'i701' } });
      const live = () => db.prisma.submittalRow.count({ where: { projectId: id, removedAt: null } });
      tenant.put('MS', 'i701 MS.xlsx', msFile('i701', 14), '2026-10-19T10:00:00.000Z');
      await pollNow(admin, queue);
      const held = await db.prisma.syncRun.findFirstOrThrow({ where: { projectId: id, status: 'NEEDS_CONFIRMATION' } });
      const run = (await admin.send('get', `/projects/${id}/sync-runs/${held.id}`)).body;
      expect(run).toMatchObject({ status: 'NEEDS_CONFIRMATION', holds: [{ code: 'MANY_ROWS_REMOVED' }] });
      expect(await live()).toBe(51);
      const confirmed = await admin.send('post', `/projects/${id}/sync-runs/${held.id}/confirm`);
      expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200);
      expect(String(confirmed.body['status'])).toMatch(/SUCCEEDED/);
      expect(await live()).toBe(14);
      const audit = await db.prisma.auditLog.findMany({ where: { projectId: id, entityId: held.id } });
      expect(audit.map((a) => a.action)).toEqual(['sync.hold.confirmed']);
      expect(audit[0]?.after).toMatchObject({ holds: 'MANY_ROWS_REMOVED', removed: 51 - 14 });
      expect(await db.prisma.submittalRow.count({ where: { projectId: id, removedAt: { not: null } } })).toBe(51 - 14);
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
