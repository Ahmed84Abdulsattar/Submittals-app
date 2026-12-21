import { writePlainWorkbook } from '@innovo/importer';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaClient } from '../../src/database';
import { createProject } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { adminClient, type TestApp } from '../http/test-app';
import { startImportingApp } from './app';
import { UploadClient } from './uploads';

const serial = (iso: string): number => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000);
const data = [
  ['P-1', 0, 'Paint', serial('2026-08-01'), serial('2026-08-10'), 'B'],
  ['P-1', 1, 'Paint', serial('2026-09-01'), null, null],
  ['P-2', 0, 'Tiles', serial('2026-08-02'), serial('2026-08-12'), 'C'],
];
const file = (statusHeader: string): Uint8Array =>
  writePlainWorkbook([{ name: 'Log', header: ['Submittal Reference No', 'Rev', 'Material Description', 'Date Submitted', 'Reply Date', statusHeader], rows: data }]);

async function seedTemplate(prisma: PrismaClient): Promise<string> {
  const template = await prisma.templateVersion.create({ data: { code: 'unified-v1', name: 'T' } });
  const set = await prisma.referenceSet.create({ data: { templateVersionId: template.id, scopeKey: 'TEMPLATE' } });
  const codes = [['A', 'APPROVED'], ['B', 'APPROVED'], ['C', 'REJECTED'], ['D', 'REJECTED'], ['E', 'OTHER'], ['TR', 'OTHER'], ['UR', 'UNDER_REVIEW'], ['NS', 'NOT_SUBMITTED']] as const;
  await prisma.statusCode.createMany({ data: codes.map(([code, category], seq) => ({ referenceSetId: set.id, code, description: code, category, seq })) });
  return template.id;
}

/** Old-format logs of a project nobody wrote a profile for (D23): detection, the mapping question, the saved mapping (D30 import). */
describe('generic legacy import (HTTP, PostgreSQL)', () => {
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

  it('imports a recognisable layout without a profile and saves the mapping for the next upload', async () => {
    const project = await createProject(db.prisma, { code: 'i900', templateVersionId: await seedTemplate(db.prisma) });
    const reply = await admin.importLog(file('Consultant Code'), { logType: 'MS', projectCode: 'i900' }, 'old.xlsx');
    expect(reply.status, JSON.stringify(reply.body)).toBe(202);
    expect(reply.body).toMatchObject({ source: 'LEGACY', logType: 'MS' });
    const rows = await db.prisma.submittalRow.findMany({ where: { projectId: project.id }, orderBy: [{ submittalRef: 'asc' }, { rev: 'asc' }] });
    expect(rows.map((r) => `${r.submittalRef}:${r.rev}:${r.revisionState}`)).toEqual(['P-1:0:S', 'P-1:1:L', 'P-2:0:L']);
    const profile = await db.prisma.mappingProfile.findUniqueOrThrow({ where: { code: 'legacy-custom-i900-ms' } });
    expect(profile).toMatchObject({ kind: 'LEGACY', projectCode: 'i900', logType: 'MS', active: true });
    expect(await db.prisma.auditLog.count({ where: { action: 'legacy.mapping.saved', projectId: project.id } })).toBe(1);
  });

  it('analyses MAPPING_REQUIRED (nothing written), then imports and saves the mapping sent with the commit; later imports need no mapping', async () => {
    const project = await createProject(db.prisma, { code: 'i901', templateVersionId: await seedTemplate(db.prisma) });
    const asked = await admin.upload('/imports/analyse', file('Outcome'), {}, 'old.xlsx');
    expect(asked.status).toBe(200);
    expect(asked.body).toMatchObject({ outcome: 'MAPPING_REQUIRED', format: 'LEGACY', logType: 'MS', sheet: 'Log' });
    expect(await db.prisma.submittalRow.count({ where: { projectId: project.id } })).toBe(0);
    expect(await db.prisma.sourceFile.count({ where: { projectId: project.id } })).toBe(0);

    const sheet = (asked.body['sheets'] as { headerRow: number; proposed: Record<string, string>; missing: string[] }[])[0];
    expect(sheet?.missing).toEqual(['status']);
    expect((asked.body['sheets'] as { sampleRows: string[][] }[])[0]?.sampleRows[0]?.slice(0, 3)).toEqual(['P-1', '0', 'Paint']);
    const commit = (columns: Record<string, string>) =>
      admin.send('post', `/imports/${String(asked.body['uploadId'])}/commit`, { logType: 'MS', projectCode: 'i901', mapping: { sheet: 'Log', headerRow: sheet?.headerRow, columns } });

    const bad = await commit({ submittalRef: 'Nope' });
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({ code: 'VALIDATION_FAILED', errors: [{ code: 'LEGACY_MAPPING_INVALID' }] });

    const done = await commit({ ...sheet?.proposed, status: 'Outcome' });
    expect(done.status, JSON.stringify(done.body)).toBe(202);
    expect(done.body).toMatchObject({ source: 'LEGACY' });
    expect(await db.prisma.submittalRow.count({ where: { projectId: project.id, source: 'LEGACY' } })).toBe(3);
    // The upload was used: the same id again is gone.
    expect((await commit({ ...sheet?.proposed, status: 'Outcome' })).status).toBe(410);

    const again = await admin.importLog(file('Outcome'), { logType: 'MS', projectCode: 'i901' }, 'next.xlsx');
    expect(again.status, JSON.stringify(again.body)).toBe(202);
  });

  it('deletes a file whose submittals carry a correction (D32 purge sets app.purge, migration purge_guard)', async () => {
    const project = await createProject(db.prisma, { code: 'i903', templateVersionId: await seedTemplate(db.prisma) });
    const reply = await admin.importLog(file('Consultant Code'), { logType: 'MS', projectCode: 'i903' }, 'old.xlsx');
    expect(reply.status, JSON.stringify(reply.body)).toBe(202);
    const fileId = String(reply.body['fileId']);
    const row = await db.prisma.submittalRow.findFirstOrThrow({ where: { sourceFileId: fileId } });
    const actor = await db.prisma.user.findFirstOrThrow({ where: { email: 'admin@innovogroup.com' } });
    await db.prisma.correction.create({ data: { projectId: project.id, submittalId: row.id, field: 'title', reason: 'typo', createdBy: actor.id } });

    const storageRef = (await db.prisma.sourceFile.findUniqueOrThrow({ where: { id: fileId } })).storageKey;
    const gone = await admin.send('delete', `/files/${fileId}`);
    expect(gone.status, JSON.stringify(gone.body)).toBe(200);
    expect(await db.prisma.sourceFile.count({ where: { id: fileId } })).toBe(0);
    // The uploaded copy is handed to the nightly sweep (sweep-note.ts); a file without a copy of ours gets no note.
    const note = await db.prisma.integrationState.findUnique({ where: { key: `legacy-upload.pruned.${fileId}` } });
    const noted = note === null ? null : (JSON.parse(note.value) as { storageKey: string }).storageKey;
    expect(noted).toBe(storageRef?.startsWith('upload:') === true ? storageRef : null);
    expect(await db.prisma.correction.count({ where: { projectId: project.id } })).toBe(0);
    // Outside a purge the trigger still refuses the delete of a correction.
    const other = await admin.importLog(file('Consultant Code'), { logType: 'MS', projectCode: 'i903' }, 'again.xlsx');
    const kept = await db.prisma.submittalRow.findFirstOrThrow({ where: { sourceFileId: String(other.body['fileId']) } });
    const c = await db.prisma.correction.create({ data: { projectId: project.id, submittalId: kept.id, field: 'title', reason: 'typo', createdBy: actor.id } });
    await expect(db.prisma.correction.delete({ where: { id: c.id } })).rejects.toThrow();
    expect(await db.prisma.correction.count({ where: { id: c.id } })).toBe(1);
  });

  it('refuses a file in which no sheet looks like a log at the analysis (nothing stored)', async () => {
    await createProject(db.prisma, { code: 'i902', templateVersionId: await seedTemplate(db.prisma) });
    const junk = writePlainWorkbook([{ name: 'Sheet1', header: ['foo', 'bar'], rows: [['1', '2']] }]);
    const reply = await admin.importLog(junk, { logType: 'MS', projectCode: 'i902' });
    expect(reply.status).toBe(200);
    expect(reply.body).toMatchObject({ outcome: 'REFUSED', code: 'LEGACY_PROFILE_NOT_RECOGNISED' });
    expect(await db.prisma.sourceFile.count()).toBe(0);
  });
});
