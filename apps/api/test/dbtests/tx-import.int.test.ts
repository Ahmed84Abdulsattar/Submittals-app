import { msSampleRows } from '@innovo/importer/fixtures';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { adminClient, type TestApp } from '../http/test-app';
import { startImportingApp } from '../importing/app';
import { UploadClient } from '../importing/uploads';
import { importFile, msWorkbook, REVISION_RULE_VIOLATIONS, secondVersionRows, seedTemplate } from './import-support';
import { waitFor, waitingOn } from './locks';

/**
 * "Database testing / transaction consistency" (D63): an import commits all-or-nothing (faults injected by a
 * trigger in the middle of the row writes and at the very end, on the run record), and imports of the same project + log
 * are serialised by the transaction-scoped advisory lock (proved by holding the lock from outside, then by racing commits).
 */
const FAULTS = {
  rows: `CREATE TRIGGER dbt_fault BEFORE INSERT OR UPDATE ON submittal_rows FOR EACH ROW
           WHEN (NEW.submittal_ref = 'iXXX-MS-STR-0013') EXECUTE FUNCTION dbt_fault()`,
  end: `CREATE TRIGGER dbt_fault BEFORE INSERT OR UPDATE ON sync_runs FOR EACH ROW
          WHEN (NEW.status IN ('SUCCEEDED', 'SUCCEEDED_WITH_WARNINGS')) EXECUTE FUNCTION dbt_fault()`,
} as const;

describe('transaction consistency of imports (D63)', () => {
  let db: TestDatabase;
  let testApp: TestApp;
  let admin: UploadClient;
  let outside: pg.Client;
  const sql = <T>(text: string, params: unknown[] = []) => db.prisma.$queryRawUnsafe<T[]>(text, ...params);

  beforeAll(async () => {
    db = await startTestDatabase();
    testApp = await startImportingApp(db.url);
    outside = new pg.Client({ connectionString: db.ownerUrl });
    await outside.connect();
    await db.prisma.$executeRawUnsafe(`CREATE FUNCTION dbt_fault() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'injected fault on %', TG_TABLE_NAME; END $$`);
  }, 180_000);
  afterAll(async () => {
    await outside?.end();
    await testApp?.close();
    await db?.stop();
  });
  beforeEach(async () => {
    await db.reset();
    await adminClient(testApp, db.prisma);
    await seedTemplate(db.prisma);
    admin = await UploadClient.signIn(testApp, 'admin@innovogroup.com');
  });

  /** Fingerprint of everything an import writes for a project (rows incl. computed columns, files, project header). */
  const fingerprint = async (code: string) =>
    (await sql<{ rows: string; files: string; header: string; n: number }>(`
      SELECT (SELECT md5(coalesce(string_agg(t::text, '|' ORDER BY t.id), '')) FROM submittal_rows t WHERE t.project_id = p.id) AS rows,
             (SELECT md5(coalesce(string_agg(f.id || f.status::text, '|' ORDER BY f.id), '')) FROM source_files f WHERE f.project_id = p.id) AS files,
             md5(row(p.name, p.client, p.last_synced_at, p.review_days_rev0)::text) AS header,
             (SELECT count(*)::int FROM submittal_rows t WHERE t.project_id = p.id) AS n
      FROM projects p WHERE p.code = $1`, [code]))[0];
  const withFault = async <T>(where: keyof typeof FAULTS, work: () => Promise<T>): Promise<T> => {
    await db.prisma.$executeRawUnsafe(FAULTS[where]);
    try {
      return await work();
    } finally {
      await db.prisma.$executeRawUnsafe(`DROP TRIGGER dbt_fault ON ${where === 'rows' ? 'submittal_rows' : 'sync_runs'}`);
    }
  };

  for (const where of ['rows', 'end'] as const) {
    it(`a fault ${where === 'rows' ? 'in the middle of the row writes' : 'on the final run record'} rolls back the whole first import`, async () => {
      const failed = await withFault(where, () => importFile(admin, 'i810', msWorkbook('i810', msSampleRows())).catch((e: Error) => e));
      expect(failed).toBeInstanceOf(Error);
      expect(await db.prisma.submittalRow.count()).toBe(0);
      expect(await db.prisma.sourceFile.count({ where: { status: 'ACTIVE' } })).toBe(0);
      expect(await db.prisma.syncRun.count({ where: { status: { in: ['SUCCEEDED', 'SUCCEEDED_WITH_WARNINGS'] } } })).toBe(0);
      // The failure is visible on the sync status (recorded after the rollback, in its own transaction).
      expect((await db.prisma.syncRun.findMany({ select: { status: true } })).map((r) => r.status)).toEqual(['FAILED']);
      // The project shell is created BEFORE the sync transaction (commit-import target()): it stays, empty.
      expect((await db.prisma.project.findMany({ select: { code: true, lastSyncedAt: true } }))).toEqual([{ code: 'i810', lastSyncedAt: null }]);
      // The same upload succeeds once the fault is gone.
      await importFile(admin, 'i810', msWorkbook('i810', msSampleRows()));
      expect(await db.prisma.submittalRow.count()).toBe(51);
    });
  }

  it('a fault on the final run record of a re-import leaves the previous data byte-for-byte unchanged', async () => {
    await importFile(admin, 'i811', msWorkbook('i811', msSampleRows()));
    const before = await fingerprint('i811');
    const failed = await withFault('end', () => importFile(admin, 'i811', msWorkbook('i811', secondVersionRows()), 'v2.xlsx').catch((e: Error) => e));
    expect(failed).toBeInstanceOf(Error);
    const after = await fingerprint('i811');
    // Only the REJECTED file of the failed run is added to the files; rows and header are untouched.
    expect({ rows: after?.rows, header: after?.header, n: after?.n }).toEqual({ rows: before?.rows, header: before?.header, n: 51 });
    expect(await sql(REVISION_RULE_VIOLATIONS)).toEqual([]);
    const statuses = await db.prisma.sourceFile.findMany({ orderBy: { createdAt: 'asc' }, select: { status: true } });
    expect(statuses.map((s) => s.status)).toEqual(['ACTIVE', 'REJECTED']);
  });

  it('an import waits for the advisory lock of its project + log and writes nothing before it has it', async () => {
    await importFile(admin, 'i812', msWorkbook('i812', msSampleRows()));
    const project = await db.prisma.project.findFirstOrThrow({ where: { code: 'i812' } });
    await outside.query(`SELECT pg_advisory_lock(hashtextextended($1, 0))`, [`sync:${project.id}:MS`]);
    let settled = false;
    const pending = importFile(admin, 'i812', msWorkbook('i812', secondVersionRows()), 'v2.xlsx').finally(() => (settled = true));
    try {
      await waitFor(async () => (await waitingOn(outside, 'advisory')) > 0, 'the import to wait on the advisory lock');
      expect(settled).toBe(false);
      expect(await db.prisma.submittalRow.count({ where: { projectId: project.id, removedAt: { not: null } } })).toBe(0);
    } finally {
      await outside.query(`SELECT pg_advisory_unlock(hashtextextended($1, 0))`, [`sync:${project.id}:MS`]);
    }
    await pending;
    expect(await db.prisma.submittalRow.count({ where: { projectId: project.id, removedAt: { not: null } } })).toBe(2);
  });

  it('racing commits of the same project + log all apply one after the other; the result is one complete version', async () => {
    await importFile(admin, 'i813', msWorkbook('i813', msSampleRows()));
    const versions = [msSampleRows(), secondVersionRows(), msSampleRows().slice(0, 40), secondVersionRows().slice(5)];
    const analysed = [];
    for (const [i, rows] of versions.entries()) analysed.push(await admin.upload('/imports/analyse', msWorkbook('i813', rows), {}, `race-${i}.xlsx`));
    const replies = await Promise.all(analysed.map((a) =>
      admin.send('post', `/imports/${String(a.body['uploadId'])}/commit`, { logType: 'MS', projectCode: 'i813' })));
    expect(replies.map((r) => r.status)).toEqual([202, 202, 202, 202]);
    const runs = await db.prisma.syncRun.findMany({ where: { project: { code: 'i813' } }, select: { status: true } });
    expect(runs.filter((r) => r.status.startsWith('SUCCEEDED'))).toHaveLength(5);
    // Exactly one ACTIVE file, and the live rows are exactly the rows of that file's version.
    const active = await db.prisma.sourceFile.findFirstOrThrow({ where: { project: { code: 'i813' }, status: 'ACTIVE' } });
    const live = await db.prisma.submittalRow.findMany({ where: { project: { code: 'i813' }, removedAt: null }, select: { sourceFileId: true } });
    expect(new Set(live.map((r) => r.sourceFileId))).toEqual(new Set([active.id]));
    const winner = versions[Number(/race-(\d)/.exec(active.fileName)?.[1])] ?? [];
    expect(live).toHaveLength(winner.length);
    expect(await sql(REVISION_RULE_VIOLATIONS)).toEqual([]);
  });

  it('two first imports of the same NEW Project Code at once make one project, not two and not a half-written one', async () => {
    const a = await admin.upload('/imports/analyse', msWorkbook('i814', msSampleRows()), {}, 'a.xlsx');
    const b = await admin.upload('/imports/analyse', msWorkbook('i814', msSampleRows().slice(0, 30)), {}, 'b.xlsx');
    const body = { logType: 'MS', projectCode: 'i814', projectName: 'Twin' };
    const replies = await Promise.all([a, b].map((u) => admin.send('post', `/imports/${String(u.body['uploadId'])}/commit`, body)));
    expect(replies.map((r) => r.status).sort(), JSON.stringify(replies.map((r) => r.body))).toEqual([202, 202]);
    expect(await db.prisma.project.count({ where: { code: { equals: 'i814', mode: 'insensitive' } } })).toBe(1);
    expect(await db.prisma.sourceFile.count({ where: { status: 'ACTIVE' } })).toBe(1);
    expect([51, 30]).toContain(await db.prisma.submittalRow.count({ where: { removedAt: null } }));
  });
});
