import { readFileSync } from 'node:fs';
import { buildMsSampleWorkbook, buildSdSyntheticWorkbook } from '@innovo/importer/fixtures';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { adminClient, type TestApp } from '../http/test-app';
import { startImportingApp } from './app';
import { UploadClient } from './uploads';

const fixture = <T>(name: string): T =>
  JSON.parse(readFileSync(new URL(`../../../../docs/data/fixtures/${name}`, import.meta.url), 'utf8')) as T;

interface MsExpected {
  rows: number;
  revisionStates: Record<string, number>;
  latestStatusCounts: Record<string, number>;
}
interface SdExpected {
  rowsWritten: number;
  rowsInReview: number;
  rowsImported: number;
  rowsSkipped: number;
  skipped: { row: number; reason: string; fields: string[] }[];
  revisionStates: Record<string, number>;
  latestStatusCounts: Record<string, number>;
  normalisedStatuses: number;
  warningsTotal: number;
  warningsByCode: Record<string, number>;
}

const ms = fixture<MsExpected>('ms-sample-expected.json');
const sd = fixture<SdExpected>('sd-synthetic-expected.json');

/** The sync pipeline end to end: real HTTP, real PostgreSQL, the real submittals and projects modules. */
describe('importing (HTTP, PostgreSQL): the acceptance files', () => {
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

  async function stateCounts(projectId: string, logType: 'SD' | 'MS') {
    const rows = await db.prisma.submittalRow.findMany({ where: { projectId, logType, removedAt: null }, select: { revisionState: true, status: true } });
    const states: Record<string, number> = { L: 0, S: 0, X: 0 };
    const latest: Record<string, number> = { A: 0, B: 0, C: 0, D: 0, E: 0, TR: 0, UR: 0, NS: 0 };
    for (const r of rows) {
      states[r.revisionState] = (states[r.revisionState] ?? 0) + 1;
      if (r.revisionState === 'L' && r.status !== null) latest[r.status] = (latest[r.status] ?? 0) + 1;
    }
    return { states, latest, total: rows.length };
  }

  it('imports the Material template sample (51 rows): L 40 / S 11 and the latest status counts of the expected fixture', async () => {
    const reply = await admin.importLog(buildMsSampleWorkbook('i100'), {}, 'ms.xlsx');
    expect(reply.status, JSON.stringify(reply.body)).toBe(202);
    expect(reply.body).toMatchObject({ status: 'SUCCEEDED', createdProject: true, logType: 'MS', source: 'UNIFIED' });
    const run = reply.body as { projectId: string; counts: Record<string, number>; id: string };
    expect(run.counts).toMatchObject({ rows: ms.rows, new: ms.rows, skipped: 0, removed: 0 });
    const counted = await stateCounts(run.projectId, 'MS');
    expect(counted.total).toBe(ms.rows);
    expect(counted.states).toEqual(ms.revisionStates);
    expect(counted.latest).toEqual(ms.latestStatusCounts);

    const project = await db.prisma.project.findUniqueOrThrow({ where: { id: run.projectId } });
    // An admin's import creates the project ACTIVE (D30).
    expect(project).toMatchObject({ status: 'ACTIVE', reviewDaysRev0: 14, reviewDaysResubmission: 14 });
    expect(project.lastSyncedAt).not.toBeNull();
  });

  it('imports the synthetic Shop Drawing workbook: counts, skipped rows, warnings and revision states of the expected fixture', async () => {
    const reply = await admin.importLog(buildSdSyntheticWorkbook(), {}, 'sd.xlsx');
    expect(reply.status, JSON.stringify(reply.body)).toBe(202);
    const run = reply.body as { projectId: string; id: string; counts: Record<string, number> };
    expect(run.counts).toMatchObject({
      // D33: rows held for review are not counted as read rows of the run.
      rows: sd.rowsWritten - sd.rowsInReview,
      new: sd.rowsImported,
      skipped: sd.rowsSkipped,
      warnings: sd.warningsTotal,
      normalisedStatuses: sd.normalisedStatuses,
    });
    const counted = await stateCounts(run.projectId, 'SD');
    expect(counted.states).toEqual(sd.revisionStates);
    expect(counted.latest).toEqual(sd.latestStatusCounts);

    const skipped = await db.prisma.skippedRow.findMany({ where: { syncRunId: run.id }, orderBy: [{ rowNumber: 'asc' }, { id: 'asc' }] });
    expect(skipped.map((s) => ({ row: s.rowNumber, reason: s.reason, fields: s.fields }))).toEqual(sd.skipped);

    const warnings = await db.prisma.rowWarning.findMany({ where: { syncRunId: run.id }, select: { code: true } });
    const byCode: Record<string, number> = {};
    for (const w of warnings) byCode[w.code] = (byCode[w.code] ?? 0) + 1;
    expect(byCode).toEqual(sd.warningsByCode);
    expect(warnings).toHaveLength(sd.warningsTotal);
  });

  it('a file that is not a workbook is refused by the analysis and changes nothing', async () => {
    const first = await admin.importLog(buildMsSampleWorkbook('i100'));
    const projectId = first.body['projectId'] as string;
    const before = await stateCounts(projectId, 'MS');
    const bad = await admin.importLog(new TextEncoder().encode('not a workbook'));
    expect(bad.status).toBe(200);
    expect(bad.body).toMatchObject({ outcome: 'REFUSED', code: 'NOT_XLSX' });
    expect(await stateCounts(projectId, 'MS')).toEqual(before);
    expect(await db.prisma.sourceFile.count()).toBe(1);
    expect(await db.prisma.syncRun.count()).toBe(1);
  });

  it('the same file again is imported again (D30) and finds nothing new; a file of another project is a 422 and changes nothing', async () => {
    const bytes = buildMsSampleWorkbook('i100');
    const first = await admin.importLog(bytes);
    const projectId = first.body['projectId'] as string;
    const again = await admin.importLog(bytes);
    expect(again.status, JSON.stringify(again.body)).toBe(202);
    expect(again.body['id']).not.toBe(first.body['id']);
    expect(again.body).toMatchObject({ counts: { new: 0, changed: 0, removed: 0, unchanged: ms.rows } });
    const before = await stateCounts(projectId, 'MS');
    const other = await admin.importLog(buildMsSampleWorkbook('i999'), { projectCode: 'i100' });
    expect(other.status).toBe(422);
    expect(other.body).toMatchObject({ code: 'IMPORT_FILE_INVALID', errors: [{ path: 'file', code: 'PROJECT_CODE_MISMATCH' }] });
    expect(await stateCounts(projectId, 'MS')).toEqual(before);
    expect(await db.prisma.project.count({ where: { code: 'i999' } })).toBe(0);
  });

  it('answers 404 for an unknown or malformed run id, never an error', async () => {
    const first = await admin.importLog(buildMsSampleWorkbook('i100'));
    const projectId = first.body['projectId'] as string;
    for (const id of ['nope', '00000000-0000-4000-8000-000000000000']) {
      expect((await admin.send('get', `/projects/${projectId}/sync-runs/${id}`)).status).toBe(404);
      expect((await admin.send('post', `/projects/${projectId}/sync-runs/${id}/confirm`)).status).toBe(404);
    }
  });
});
