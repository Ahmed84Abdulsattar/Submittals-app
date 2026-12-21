import { buildAbSyntheticWorkbook } from '@innovo/importer/fixtures';
import { writePlainWorkbook } from '@innovo/importer';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { adminClient, type TestApp } from '../http/test-app';
import { startImportingApp } from './app';
import { UploadClient } from './uploads';

/** D41 / ADR-0015 end to end: an As Built log (the SD template, sheet "AB Log") over real HTTP and PostgreSQL. */
describe('As Built import (HTTP, PostgreSQL)', () => {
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

  async function seedTemplate(): Promise<void> {
    const template = await db.prisma.templateVersion.create({ data: { code: 'unified-v1', name: 'T' } });
    const set = await db.prisma.referenceSet.create({ data: { templateVersionId: template.id, scopeKey: 'TEMPLATE' } });
    const codes = [['A', 'APPROVED'], ['B', 'APPROVED'], ['C', 'REJECTED'], ['D', 'REJECTED'], ['E', 'OTHER'], ['TR', 'OTHER'], ['UR', 'UNDER_REVIEW'], ['NS', 'NOT_SUBMITTED']] as const;
    await db.prisma.statusCode.createMany({ data: codes.map(([code, category], seq) => ({ referenceSetId: set.id, code, description: code, category, seq })) });
  }

  beforeEach(async () => {
    await db.reset();
    await adminClient(testApp, db.prisma);
    await seedTemplate();
    admin = await UploadClient.signIn(testApp, 'admin@innovogroup.com');
  });

  it('analyses an As-Built Log as AB, commits AB rows with their locations, replaces and undoes', async () => {
    const one = await admin.upload('/imports/analyse', buildAbSyntheticWorkbook({ projectCode: 'i720', rows: 10, sheetName: 'As-Built Log' }), {}, 'one.xlsx');
    expect(one.body).toMatchObject({ outcome: 'READY', format: 'UNIFIED', logType: 'AB', project: { code: 'i720', exists: false }, counts: { rows: 10, new: 10 } });
    const first = await admin.send('post', `/imports/${String(one.body['uploadId'])}/commit`, { logType: 'AB', projectCode: 'i720', projectName: 'AB Tower' });
    expect(first.status, JSON.stringify(first.body)).toBe(202);
    const project = await db.prisma.project.findFirstOrThrow({ where: { code: 'i720' } });
    const live = () => db.prisma.submittalRow.count({ where: { projectId: project.id, logType: 'AB', removedAt: null } });
    expect(await live()).toBe(10);
    const row = await db.prisma.submittalRow.findFirstOrThrow({ where: { projectId: project.id, submittalRef: 'i720-AB-STR-0001' } });
    expect(row).toMatchObject({ logType: 'AB', category: '1.04 Concrete Works', location2: 'Tower A' });

    const two = await admin.upload('/imports/analyse', buildAbSyntheticWorkbook({ projectCode: 'i720' }), {}, 'two.xlsx');
    expect(two.body).toMatchObject({ logType: 'AB', project: { exists: true }, counts: { new: 5, unchanged: 10 } });
    const run2 = await admin.send('post', `/imports/${String(two.body['uploadId'])}/commit`, { logType: 'AB', projectCode: 'i720' });
    expect(run2.status).toBe(202);
    expect(await live()).toBe(15);
    expect(await db.prisma.sourceFile.count({ where: { projectId: project.id, logType: 'AB', status: 'ACTIVE' } })).toBe(1);

    const undone = await admin.send('post', `/files/${String(run2.body['fileId'])}/undo`);
    expect(undone.status).toBe(200);
    expect(undone.body).toMatchObject({ action: 'UNDO', nowInUse: { id: first.body['fileId'] } });
    expect(await live()).toBe(10);
  });

  it('refuses an old-format log committed as As Built: no project, no file', async () => {
    const old = writePlainWorkbook([{
      name: 'Log',
      header: ['Submittal Reference No', 'Rev', 'Material Description', 'Date Submitted', 'Reply Date', 'Consultant Code'],
      rows: [['P-1', 0, 'Paint', 46000, 46010, 'B']],
    }]);
    const analysed = await admin.upload('/imports/analyse', old, {}, 'i721 As Built.xlsx');
    expect(analysed.body).toMatchObject({ format: 'LEGACY', logType: 'MS' });
    const commit = await admin.send('post', `/imports/${String(analysed.body['uploadId'])}/commit`, { logType: 'AB', projectCode: 'i721', projectName: 'Old' });
    expect(commit.status).toBe(400);
    expect(commit.body).toMatchObject({ code: 'VALIDATION_FAILED', errors: [{ path: 'logType', code: 'LEGACY_AS_BUILT' }] });
    expect(await db.prisma.project.count({ where: { code: 'i721' } })).toBe(0);
    expect(await db.prisma.sourceFile.count()).toBe(0);
  });
});
