import { LEGACY_PROFILES, UNIFIED_MS_V1 } from '@innovo/importer';
import { buildLegacyWorkbook, buildUnifiedWorkbook, msSampleRows } from '@innovo/importer/fixtures';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaClient } from '../../src/database';
import { createProject } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { adminClient, type TestApp } from '../http/test-app';
import { startImportingApp } from './app';
import { UploadClient } from './uploads';

const profile = LEGACY_PROFILES.find((p) => p.logType === 'MS');
if (profile === undefined) throw new TypeError('the registry has no legacy Material profile');

const legacyRow = (ref: string, rev: number, status: string) => ({
  submittalRef: ref,
  rev,
  subcontractor: 'Sub A',
  dateSubmitted: '2026-08-01',
  dateReturned: '2026-08-20',
  status,
});
const legacyFile = (): Uint8Array =>
  buildLegacyWorkbook(profile, [legacyRow('MS-LEG-001', 0, 'C'), legacyRow('MS-LEG-001', 1, 'A'), legacyRow('MS-LEG-002', 0, 'B')]);
const unifiedFile = (code: string): Uint8Array =>
  buildUnifiedWorkbook({
    profile: UNIFIED_MS_V1,
    header: { name: 'P', code, client: 'C', consultant: 'K', mainContractor: 'M', reviewDaysRev0: 14, reviewDaysResubmission: 14 },
    rows: msSampleRows().slice(0, 20),
  });

/** The template's status codes, as the seed loads them: a legacy log is read against a project that already has them. */
async function seedTemplate(prisma: PrismaClient): Promise<string> {
  const template = await prisma.templateVersion.create({ data: { code: 'unified-v1', name: 'T' } });
  const set = await prisma.referenceSet.create({ data: { templateVersionId: template.id, scopeKey: 'TEMPLATE' } });
  const codes = [
    ['A', 'APPROVED'],
    ['B', 'APPROVED'],
    ['C', 'REJECTED'],
    ['D', 'REJECTED'],
    ['E', 'OTHER'],
    ['TR', 'OTHER'],
    ['UR', 'UNDER_REVIEW'],
    ['NS', 'NOT_SUBMITTED'],
  ] as const;
  await prisma.statusCode.createMany({
    data: codes.map(([code, category], seq) => ({ referenceSetId: set.id, code, description: code, category, seq })),
  });
  return template.id;
}

/** The transitional legacy importer (ADR-0011): manual upload, all revisions, then the held switch to the unified file. */
describe('legacy import and LEGACY_SWITCH (HTTP, PostgreSQL)', () => {
  let db: TestDatabase;
  let testApp: TestApp;
  let admin: UploadClient;

  beforeAll(async () => {
    db = await startTestDatabase();
    testApp = await startImportingApp(db.url);
  });
  afterAll(async () => {
    await testApp?.close();
    await db?.stop();
  });
  beforeEach(async () => {
    await db.reset();
    await adminClient(testApp, db.prisma);
    admin = await UploadClient.signIn(testApp, 'admin@innovogroup.com');
  });

  it('imports every revision of the legacy log, holds the first unified file, and retires the legacy rows on confirmation', async () => {
    const project = await createProject(db.prisma, { code: profile.project, templateVersionId: await seedTemplate(db.prisma) });
    const legacy = await admin.upload(`/projects/${project.id}/legacy-files`, legacyFile(), { logType: 'MS', profileId: profile.id });
    expect(legacy.status, JSON.stringify(legacy.body)).toBe(202);
    expect(legacy.body).toMatchObject({ source: 'LEGACY', logType: 'MS' });
    expect(String(legacy.body['status'])).toMatch(/SUCCEEDED/);
    const rows = await db.prisma.submittalRow.findMany({ where: { projectId: project.id, source: 'LEGACY' }, orderBy: [{ submittalRef: 'asc' }, { rev: 'asc' }] });
    expect(rows.map((r) => `${r.submittalRef}:${r.rev}:${r.revisionState}`)).toEqual(['MS-LEG-001:0:S', 'MS-LEG-001:1:L', 'MS-LEG-002:0:L']);
    expect(rows.every((r) => r.overdueSource === 'CALCULATED')).toBe(true);
    const file = await db.prisma.sourceFile.findFirstOrThrow({ where: { projectId: project.id } });
    expect(file).toMatchObject({ origin: 'LEGACY_UPLOAD', source: 'LEGACY', status: 'ACTIVE' });

    const held = await admin.upload(`/projects/${project.id}/source-files/upload`, unifiedFile(project.code));
    expect(held.body).toMatchObject({ status: 'NEEDS_CONFIRMATION', holds: [{ code: 'LEGACY_SWITCH', legacyRowsToRetire: 3 }] });
    expect(await db.prisma.submittalRow.count({ where: { projectId: project.id, source: 'UNIFIED' } })).toBe(0);
    expect(await db.prisma.submittalRow.count({ where: { projectId: project.id, source: 'LEGACY', retiredAt: null } })).toBe(3);

    const confirmed = await admin.send('post', `/projects/${project.id}/sync-runs/${String(held.body['id'])}/confirm`);
    expect(confirmed.status).toBe(200);
    expect(await db.prisma.submittalRow.count({ where: { projectId: project.id, source: 'UNIFIED', removedAt: null } })).toBe(20);
    expect(await db.prisma.submittalRow.count({ where: { projectId: project.id, source: 'LEGACY', retiredAt: { not: null } } })).toBe(3);
    const files = await db.prisma.sourceFile.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' } });
    expect(files.map((f) => `${f.source}:${f.status}`)).toEqual(['LEGACY:SUPERSEDED', 'UNIFIED:ACTIVE']);

    const again = await admin.upload(`/projects/${project.id}/legacy-files`, legacyFile(), { logType: 'MS', profileId: profile.id });
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'CONFLICT', errors: [{ code: 'LEGACY_UPLOAD_REFUSED' }] });
  });

  /** A project on an old-format log, and its first current-template file, held. */
  const heldSwitch = async () => {
    const project = await createProject(db.prisma, { code: profile.project, templateVersionId: await seedTemplate(db.prisma) });
    await admin.upload(`/projects/${project.id}/legacy-files`, legacyFile(), { logType: 'MS', profileId: profile.id });
    const held = await admin.upload(`/projects/${project.id}/source-files/upload`, unifiedFile(project.code));
    return { project, runId: String(held.body['id']), fileId: String(held.body['fileId']) };
  };
  const live = (projectId: string, source: 'LEGACY' | 'UNIFIED') =>
    db.prisma.submittalRow.count({ where: { projectId, source, retiredAt: null, removedAt: null } });
  const fileStates = async (projectId: string) =>
    (await db.prisma.sourceFile.findMany({ where: { projectId }, orderBy: { createdAt: 'asc' } })).map((f) => `${f.source}:${f.status}`);

  it('A4: a held switch tells the figures of both logs; undoing it brings back exactly the old-format log', async () => {
    const { project, runId, fileId } = await heldSwitch();
    const waiting = await admin.send('get', `/files/${fileId}`);
    expect(waiting.body).toMatchObject({
      status: 'WAITING',
      counts: { added: 20, changed: 0, removed: 0 },
      waiting: { rows: 20, oldFormat: { rows: 3, submittals: 2 }, holds: [{ code: 'LEGACY_SWITCH' }] },
    });
    const oldIds = (await db.prisma.submittalRow.findMany({ where: { projectId: project.id, source: 'LEGACY' }, orderBy: { id: 'asc' } })).map((r) => r.id);
    await admin.send('post', `/projects/${project.id}/sync-runs/${runId}/confirm`);
    expect([await live(project.id, 'LEGACY'), await live(project.id, 'UNIFIED')]).toEqual([0, 20]);

    const preview = await admin.send('get', `/files/${fileId}/undo/preview`);
    expect(preview.body).toMatchObject({ allowed: true, logBecomesEmpty: false });
    const undone = await admin.send('post', `/files/${fileId}/undo`);
    expect(undone.status, JSON.stringify(undone.body)).toBe(200);
    expect([await live(project.id, 'LEGACY'), await live(project.id, 'UNIFIED')]).toEqual([3, 0]);
    expect(await fileStates(project.id)).toEqual(['LEGACY:ACTIVE', 'UNIFIED:REJECTED']);
    const back = await db.prisma.submittalRow.findMany({ where: { projectId: project.id, source: 'LEGACY', retiredAt: null }, orderBy: { id: 'asc' } });
    expect(back.map((r) => r.id)).toEqual(oldIds);
    expect(back.every((r) => r.retiredBySyncRunId === null)).toBe(true);
    expect(await db.prisma.auditLog.count({ where: { projectId: project.id, action: 'legacy.restored' } })).toBe(1);

    // Old-format uploads are open again, and the undone file can be used again.
    expect((await admin.upload(`/projects/${project.id}/legacy-files`, legacyFile(), { logType: 'MS', profileId: profile.id })).status).toBe(202);
    expect((await admin.send('post', `/files/${fileId}/reuse`)).status).toBe(200);
    expect([await live(project.id, 'LEGACY'), await live(project.id, 'UNIFIED')]).toEqual([0, 20]);
  });

  it('A4: deleting the file that made the switch brings the old-format log back; its time is the project\'s last update', async () => {
    const { project, runId, fileId } = await heldSwitch();
    const listed = await admin.send('get', '/projects');
    const row = (listed.body['items'] as { id: string; lastSyncedAt: string | null }[]).find((p) => p.id === project.id);
    expect(row?.lastSyncedAt, 'uploaded by hand, never synced').not.toBeNull();
    await admin.send('post', `/projects/${project.id}/sync-runs/${runId}/confirm`);
    expect((await admin.send('delete', `/files/${fileId}`)).status).toBeLessThan(300);
    expect([await live(project.id, 'LEGACY'), await live(project.id, 'UNIFIED')]).toEqual([3, 0]);
    expect(await fileStates(project.id)).toEqual(['LEGACY:ACTIVE']);
  });

  it('rejecting the switch keeps the legacy rows live; the profile is found by itself without an id; another project profile is a 422', async () => {
    const project = await createProject(db.prisma, { code: profile.project, templateVersionId: await seedTemplate(db.prisma) });
    await admin.upload(`/projects/${project.id}/legacy-files`, legacyFile(), { logType: 'MS', profileId: profile.id });
    const held = await admin.upload(`/projects/${project.id}/source-files/upload`, unifiedFile(project.code));
    const rejected = await admin.send('post', `/projects/${project.id}/sync-runs/${String(held.body['id'])}/reject`);
    expect(rejected.body).toMatchObject({ status: 'DISCARDED' });
    expect(await db.prisma.submittalRow.count({ where: { projectId: project.id, source: 'LEGACY', retiredAt: null } })).toBe(3);

    // Without a profile id the project's registered profile is found by itself (D23).
    const auto = await admin.upload(`/projects/${project.id}/legacy-files`, legacyFile(), { logType: 'MS' });
    expect(auto.status).toBe(202);
    expect(auto.body).toMatchObject({ source: 'LEGACY' });

    const other = await createProject(db.prisma, { code: 'someone-else', templateVersionId: (await db.prisma.templateVersion.findFirstOrThrow()).id });
    const mismatch = await admin.upload(`/projects/${other.id}/legacy-files`, legacyFile(), { logType: 'MS', profileId: profile.id });
    expect(mismatch.status).toBe(422);
    expect(mismatch.body).toMatchObject({ code: 'IMPORT_FILE_INVALID', errors: [{ code: 'PROJECT_CODE_MISMATCH' }] });
  });
});
