import { readFileSync } from 'node:fs';
import { buildMsSampleWorkbook, buildSdSyntheticWorkbook, buildUnifiedWorkbook, msSampleRows } from '@innovo/importer/fixtures';
import { UNIFIED_MS_V1 } from '@innovo/importer';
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

const header = (code: string) => ({
  name: 'Acceptance',
  code,
  client: 'C',
  consultant: 'K',
  mainContractor: 'M',
  reviewDaysRev0: 14,
  reviewDaysResubmission: 14,
});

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
    const reply = await admin.upload('/source-files/upload', buildMsSampleWorkbook('i100'), {}, 'ms.xlsx');
    expect(reply.status).toBe(202);
    expect(reply.body).toMatchObject({ status: 'SUCCEEDED', createdProject: true, logType: 'MS', source: 'UNIFIED' });
    const run = reply.body as { projectId: string; counts: Record<string, number>; id: string };
    expect(run.counts).toMatchObject({ rows: ms.rows, new: ms.rows, skipped: 0, removed: 0 });
    const counted = await stateCounts(run.projectId, 'MS');
    expect(counted.total).toBe(ms.rows);
    expect(counted.states).toEqual(ms.revisionStates);
    expect(counted.latest).toEqual(ms.latestStatusCounts);

    const project = await db.prisma.project.findUniqueOrThrow({ where: { id: run.projectId } });
    expect(project).toMatchObject({ status: 'PENDING', reviewDaysRev0: 14, reviewDaysResubmission: 14 });
    expect(project.lastSyncedAt).not.toBeNull();
  });

  it('imports the synthetic Shop Drawing workbook: counts, skipped rows, warnings and revision states of the expected fixture', async () => {
    const reply = await admin.upload('/source-files/upload', buildSdSyntheticWorkbook(), {}, 'sd.xlsx');
    expect(reply.status).toBe(202);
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

    const skipped = await admin.send('get', `/projects/${run.projectId}/sync-runs/${run.id}/skipped`);
    const items = skipped.body['items'] as { row: number; reason: string; fields: string[] }[];
    expect(items.map((s) => ({ row: s.row, reason: s.reason, fields: s.fields }))).toEqual(sd.skipped);

    const warnings = await admin.send('get', `/projects/${run.projectId}/row-warnings?pageSize=200`);
    const byCode: Record<string, number> = {};
    for (const w of warnings.body['items'] as { code: string }[]) byCode[w.code] = (byCode[w.code] ?? 0) + 1;
    expect(byCode).toEqual(sd.warningsByCode);
    expect(warnings.body['total']).toBe(sd.warningsTotal);
  });

  it('the same file again is idempotent (200, the previous run); a file that is not a workbook is a 422 and changes nothing', async () => {
    const bytes = buildMsSampleWorkbook('i100');
    const first = await admin.upload('/source-files/upload', bytes);
    const projectId = first.body['projectId'] as string;
    const again = await admin.upload('/source-files/upload', bytes);
    expect(again.status).toBe(200);
    expect(again.body['id']).toBe(first.body['id']);
    const before = await stateCounts(projectId, 'MS');

    const bad = await admin.upload(`/projects/${projectId}/source-files/upload`, new TextEncoder().encode('not a workbook'));
    expect(bad.status).toBe(422);
    expect(bad.body).toMatchObject({ code: 'IMPORT_FILE_INVALID', errors: [{ path: 'file', code: 'NOT_XLSX' }] });
    expect(await stateCounts(projectId, 'MS')).toEqual(before);
    const runs = await admin.send('get', `/projects/${projectId}/sync-runs`);
    expect((runs.body['items'] as { status: string }[]).map((r) => r.status).sort()).toEqual(['REJECTED', 'SUCCEEDED']);
  });

  it('holds a file that drops most rows, applies nothing, and applies it only after a confirmation', async () => {
    const first = await admin.upload('/source-files/upload', buildMsSampleWorkbook('i100'));
    const projectId = first.body['projectId'] as string;
    const small = buildUnifiedWorkbook({ profile: UNIFIED_MS_V1, header: header('i100'), rows: msSampleRows().slice(0, 14) });
    const held = await admin.upload(`/projects/${projectId}/source-files/upload`, small);
    expect(held.body).toMatchObject({ status: 'NEEDS_CONFIRMATION', holds: [{ code: 'MANY_ROWS_REMOVED' }] });
    expect((await stateCounts(projectId, 'MS')).total).toBe(ms.rows);

    const runId = held.body['id'] as string;
    const confirmed = await admin.send('post', `/projects/${projectId}/sync-runs/${runId}/confirm`);
    expect(confirmed.status).toBe(200);
    expect(String(confirmed.body['status'])).toMatch(/SUCCEEDED/);
    expect((await stateCounts(projectId, 'MS')).total).toBe(14);
    const audit = await db.prisma.auditLog.findMany({ where: { projectId, entityId: runId } });
    expect(audit.map((a) => a.action)).toEqual(['sync.hold.confirmed']);
    expect(audit[0]?.after).toMatchObject({ holds: 'MANY_ROWS_REMOVED', removed: ms.rows - 14 });
    const removed = await db.prisma.submittalRow.count({ where: { projectId, removedAt: { not: null } } });
    expect(removed).toBe(ms.rows - 14);
    const files = await db.prisma.sourceFile.findMany({ where: { projectId }, select: { status: true } });
    expect(files.map((f) => f.status).sort()).toEqual(['ACTIVE', 'SUPERSEDED']);
  });

  it('a manual sync re-reads the kept copy and finds nothing new', async () => {
    const first = await admin.upload('/source-files/upload', buildMsSampleWorkbook('i100'));
    const projectId = first.body['projectId'] as string;
    const run = await admin.send('post', `/projects/${projectId}/sync`, { logType: 'MS' });
    expect(run.status).toBe(202);
    expect(run.body).toMatchObject({ trigger: 'MANUAL', counts: { new: 0, changed: 0, removed: 0, unchanged: ms.rows } });
  });

  it('answers 404 for an unknown or malformed run id, never an error', async () => {
    const first = await admin.upload('/source-files/upload', buildMsSampleWorkbook('i100'));
    const projectId = first.body['projectId'] as string;
    for (const id of ['nope', '00000000-0000-4000-8000-000000000000']) {
      expect((await admin.send('get', `/projects/${projectId}/sync-runs/${id}`)).status).toBe(404);
      expect((await admin.send('post', `/projects/${projectId}/sync-runs/${id}/confirm`)).status).toBe(404);
    }
  });

  it('lists the mapping profiles (unified and legacy) read-only', async () => {
    const reply = await admin.send('get', '/mapping-profiles');
    expect(reply.status).toBe(200);
    const kinds = new Set((reply.body['items'] as { kind: string }[]).map((p) => p.kind));
    expect([...kinds].sort()).toEqual(['LEGACY', 'UNIFIED']);
  });
});
