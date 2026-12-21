import { SAMPLE_DASHBOARDS, buildMsSampleWorkbook, buildUnifiedWorkbook, msSampleRows } from '@innovo/importer/fixtures';
import { UNIFIED_MS_V1 } from '@innovo/importer';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { adminClient, type TestApp } from '../http/test-app';
import { startImportingApp } from './app';
import { UploadClient } from './uploads';

const withCode = (code: string, rows = 51, dashboard?: (typeof SAMPLE_DASHBOARDS)['MS']): Uint8Array =>
  buildUnifiedWorkbook({
    profile: UNIFIED_MS_V1,
    header: { name: 'Flow Tower', code, client: 'C', consultant: 'K', mainContractor: 'M', reviewDaysRev0: 14, reviewDaysResubmission: 14 },
    rows: msSampleRows().slice(0, rows),
    ...(dashboard === undefined ? {} : { dashboard }),
  });

/** D30/D32 end to end: analyse (nothing written) -> commit (project created) -> undo -> delete, real HTTP and PostgreSQL. */
describe('one-step import (HTTP, PostgreSQL)', () => {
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
  /** The seeded template version (status codes) every admin-created project is attached to. */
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

  it('analyses without writing, refuses the placeholder, commits with a new project, undoes, then deletes a rejected file', async () => {
    const placeholder = await admin.upload('/imports/analyse', buildMsSampleWorkbook());
    expect(placeholder.status).toBe(200);
    const sample = await admin.upload('/imports/analyse', withCode('i700', 40), {}, 'one.xlsx');
    expect(sample.body).toMatchObject({ outcome: 'READY', format: 'UNIFIED', logType: 'MS', project: { code: 'i700', exists: false }, counts: { rows: 40, new: 40 }, canCommit: true });
    expect(await db.prisma.sourceFile.count()).toBe(0);
    expect(await db.prisma.project.count({ where: { code: 'i700' } })).toBe(0);

    const first = await admin.send('post', `/imports/${String(sample.body['uploadId'])}/commit`, { logType: 'MS', projectCode: 'i700', projectName: 'Flow Tower' });
    expect(first.status, JSON.stringify(first.body)).toBe(202);
    const project = await db.prisma.project.findFirstOrThrow({ where: { code: 'i700' } });
    expect(project.status).toBe('ACTIVE');

    const second = await admin.upload('/imports/analyse', withCode('i700'), {}, 'two.xlsx');
    expect(second.body).toMatchObject({ project: { exists: true }, counts: { new: 11, unchanged: 40 } });
    const run2 = await admin.send('post', `/imports/${String(second.body['uploadId'])}/commit`, { logType: 'MS', projectCode: 'i700' });
    expect(run2.status).toBe(202);
    expect(await db.prisma.submittalRow.count({ where: { projectId: project.id, removedAt: null } })).toBe(51);

    // D32: Undo import on the Files page brings the previous file back.
    const undone = await admin.send('post', `/files/${String(run2.body['fileId'])}/undo`);
    expect(undone.status).toBe(200);
    expect(undone.body).toMatchObject({ action: 'UNDO', nowInUse: { id: first.body['fileId'] } });
    expect(await db.prisma.submittalRow.count({ where: { projectId: project.id, removedAt: null } })).toBe(40);
    expect((await admin.send('post', `/files/${String(run2.body['fileId'])}/undo`)).status).toBe(409);

    // D32: deleting a file purges its rows, an undone file too (its extra rows were kept soft-removed as history).
    expect((await admin.send('delete', `/files/${String(run2.body['fileId'])}`)).status).toBe(200);
    expect(await db.prisma.sourceFile.count({ where: { id: String(run2.body['fileId']) } })).toBe(0);
    expect(await db.prisma.submittalRow.count({ where: { projectId: project.id, removedAt: null } })).toBe(40);
    // A file of another project is refused at the commit (PROJECT_CODE_MISMATCH); nothing is stored.
    const wrong = await admin.importLog(withCode('i999', 5), { projectCode: 'i700' }, 'wrong.xlsx');
    expect(wrong.status).toBe(422);
    expect(await db.prisma.sourceFile.count({ where: { fileName: 'wrong.xlsx' } })).toBe(0);
  });

  it('keeps the Excel Dashboard beside the app figures and says whether they agree (ADR-0027)', async () => {
    const importOne = async (bytes: Uint8Array, name: string): Promise<string> => {
      const analysis = await admin.upload('/imports/analyse', bytes, {}, name);
      const body = { logType: 'MS', projectCode: 'i701', projectName: 'Check Tower' };
      const run = await admin.send('post', `/imports/${String(analysis.body['uploadId'])}/commit`, body);
      expect(run.status, JSON.stringify(run.body)).toBe(202);
      return String(run.body['fileId']);
    };
    const checkOf = async (fileId: string) => (await admin.send('get', `/files/${fileId}`)).body['dashboardCheck'];
    const projectCheck = async () => {
      const project = await db.prisma.project.findFirstOrThrow({ where: { code: 'i701' } });
      return (await admin.send('get', `/projects/${project.id}`)).body['dashboardCheck'];
    };
    const same = await importOne(withCode('i701', 51, SAMPLE_DASHBOARDS.MS), 'same.xlsx');
    expect(await checkOf(same)).toMatchObject({ result: 'AGREES' });
    expect(await projectCheck()).toMatchObject({ SD: null, MS: { result: 'AGREES' }, AB: null });

    const other = await importOne(withCode('i701', 51, { ...SAMPLE_DASHBOARDS.MS, overdue: 5 }), 'other.xlsx');
    const overdue = { figure: 'overdue', excel: 5, app: 2, agrees: false };
    expect(await checkOf(other)).toMatchObject({ result: 'DIFFERS', figures: expect.arrayContaining([overdue]) });

    const without = await importOne(withCode('i701', 50), 'without.xlsx');
    expect(await checkOf(without)).toMatchObject({ result: 'NOT_SAVED' });
    expect(await projectCheck()).toMatchObject({ MS: { result: 'NOT_SAVED' } });
  });
});
