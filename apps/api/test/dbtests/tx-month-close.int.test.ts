import { msSampleRows } from '@innovo/importer/fixtures';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SubmittalReports } from '../../src/modules/submittals';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { adminClient, type TestApp } from '../http/test-app';
import { startImportingApp } from '../importing/app';
import { UploadClient } from '../importing/uploads';
import { Gate } from './gate';
import { importFile, msWorkbook, secondVersionRows, seedTemplate } from './import-support';

/**
 * "Database testing / transaction consistency" (D63): a month close (ADR-0010) while a sync is writing, on the real
 * import path (HTTP upload -> sync transaction) and the real reporting readers. The sync is stopped at its first row
 * update by a test gate; the close must freeze the committed (pre-sync) state and never part of the sync.
 */
const MONTH = '2026-09';
const SYNC_WRITES_ROW = `CREATE TRIGGER dbt_gate BEFORE UPDATE ON submittal_rows FOR EACH ROW
  WHEN (NEW.last_sync_run_id IS DISTINCT FROM OLD.last_sync_run_id) EXECUTE FUNCTION dbt_gate()`;

describe('transaction consistency: month close under concurrent writes (D63)', () => {
  let db: TestDatabase;
  let testApp: TestApp;
  let admin: UploadClient;
  let outside: pg.Client;
  let gate: Gate;
  let projectId = '';

  beforeAll(async () => {
    db = await startTestDatabase();
    testApp = await startImportingApp(db.url);
    await adminClient(testApp, db.prisma);
    await seedTemplate(db.prisma);
    admin = await UploadClient.signIn(testApp, 'admin@innovogroup.com');
    outside = new pg.Client({ connectionString: db.ownerUrl });
    await outside.connect();
    gate = await Gate.install(db.prisma, outside);
    await importFile(admin, 'i820', msWorkbook('i820', msSampleRows()));
    projectId = (await db.prisma.project.findFirstOrThrow({ where: { code: 'i820' } })).id;
  }, 180_000);
  afterAll(async () => {
    await outside?.end();
    await testApp?.close();
    await db?.stop();
  });

  const liveLatest = () => db.prisma.submittalRow.findMany({
    where: { projectId, removedAt: null, revisionState: 'L' }, select: { submittalRef: true, rev: true }, orderBy: [{ submittalRef: 'asc' }, { rev: 'asc' }],
  });
  const frozen = (version: number) => db.prisma.monthSnapshot.findFirstOrThrow({
    where: { projectId, logType: 'MS', month: MONTH, version }, include: { rows: { orderBy: { seq: 'asc' } } },
  });
  const key = (r: { submittalRef: string; rev: number }) => `${r.submittalRef}/${r.rev}`;

  it('a close while a re-import is half-written freezes the pre-import rows; the import then commits; the month stays frozen', async () => {
    const before = (await liveLatest()).map(key);
    // What the month holds with nothing else running: the rows as at its last day.
    const quiet = await admin.send('post', `/projects/${projectId}/snapshots/${MONTH}/close`, {});
    expect(quiet.status, JSON.stringify(quiet.body)).toBe(201);
    const v1 = await frozen(1);
    const [, closed] = await gate.interleave(
      SYNC_WRITES_ROW,
      () => importFile(admin, 'i820', msWorkbook('i820', secondVersionRows()), 'v2.xlsx'),
      () => admin.send('post', `/projects/${projectId}/snapshots/${MONTH}/reclose`, { reason: 'while a sync is writing' }),
    );
    expect(closed.status, JSON.stringify(closed.body)).toBe(201);
    const v2 = await frozen(2);
    expect(v2.rows.map(key)).toEqual(v1.rows.map(key));
    expect(v2.kpis).toEqual(v1.kpis);
    expect((v2.kpis as { tiles: { total: number } }).tiles.total).toBe(v2.rows.length);
    // The import committed afterwards (new top revision of STR-0013, STR-0007 rev 2 gone) ...
    const after = (await liveLatest()).map(key);
    expect(after).toContain('iXXX-MS-STR-0013/3');
    expect(after).not.toEqual(before);
    // ... and the frozen month did not move.
    expect((await frozen(2)).rows.map(key)).toEqual(v1.rows.map(key));
  });

  it('stress: re-closes racing imports that flip between two versions; every frozen version agrees with itself', async () => {
    const versions = [msWorkbook('i820', msSampleRows()), msWorkbook('i820', secondVersionRows())];
    for (let i = 0; i < 8; i += 1) {
      const [, reclose] = await Promise.all([
        importFile(admin, 'i820', versions[i % 2] ?? new Uint8Array(), `flip-${i}.xlsx`),
        admin.send('post', `/projects/${projectId}/snapshots/${MONTH}/reclose`, { reason: `stress test re-close ${i}` }),
      ]);
      expect(reclose.status, JSON.stringify(reclose.body)).toBe(201);
    }
    const all = await db.prisma.monthSnapshot.findMany({ where: { projectId, month: MONTH }, include: { rows: true }, orderBy: { version: 'asc' } });
    expect(all.map((v) => v.version)).toEqual(Array.from({ length: all.length }, (_, i) => i + 1));
    const inconsistent = all
      .map((v) => ({ v: v.version, total: (v.kpis as { tiles: { total: number } }).tiles.total, rows: v.rows.length }))
      .filter((x) => x.total !== x.rows);
    expect(inconsistent).toEqual([]);
    // Each version is one of the two states, never a mix.
    const sizes = new Set(all.map((v) => v.rows.length));
    expect(sizes.size).toBeLessThanOrEqual(2);
  });

  it('an import that commits between the figures and the kept rows of a close does not reach that close', async () => {
    await importFile(admin, 'i820', msWorkbook('i820', msSampleRows()), 'whole.xlsx');
    const reports = testApp.app.get(SubmittalReports, { strict: false });
    const read = reports.presentLatestRows.bind(reports);
    const spy = vi.spyOn(reports, 'presentLatestRows').mockImplementationOnce(async (...args) => {
      await importFile(admin, 'i820', msWorkbook('i820', msSampleRows().slice(0, 45)), 'shorter.xlsx');
      return read(...args);
    });
    const url = `/projects/${projectId}/snapshots/${MONTH}/reclose`;
    const newest = () => db.prisma.monthSnapshot.findFirstOrThrow({ where: { projectId, month: MONTH }, include: { rows: true }, orderBy: { version: 'desc' } });
    expect((await admin.send('post', url, { reason: 'an import commits half-way' })).status).toBe(201);
    expect(spy).toHaveBeenCalledTimes(1);
    const during = await newest();
    expect(during.rows).toHaveLength((during.kpis as { tiles: { total: number } }).tiles.total);
    // The import did commit: the next close sees fewer rows.
    expect((await admin.send('post', url, { reason: 'after that import' })).status).toBe(201);
    expect((await newest()).rows.length).toBeLessThan(during.rows.length);
    spy.mockRestore();
  });
});
