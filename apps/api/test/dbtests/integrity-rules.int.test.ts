import { msSampleRows } from '@innovo/importer/fixtures';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { adminClient, type TestApp } from '../http/test-app';
import { startImportingApp } from '../importing/app';
import { UploadClient } from '../importing/uploads';
import { importFile, msWorkbook, REVISION_RULE_VIOLATIONS, secondVersionRows, seedTemplate } from './import-support';

/**
 * "Database testing / data integrity" (D63), business rules held by the stored data after REAL syncs (HTTP upload ->
 * importer -> sync transaction -> PostgreSQL): the L/S/X revision rule, every log row kept (soft removal), one active log
 * per project and log type, idempotent re-import, and KPI read models equal to the rows they summarise.
 */
describe('data integrity: business rules after real syncs (D63)', () => {
  let db: TestDatabase;
  let testApp: TestApp;
  let admin: UploadClient;
  let projectId = '';
  const q = async <T>(sql: string, params: unknown[] = []): Promise<T[]> => db.prisma.$queryRawUnsafe<T[]>(sql, ...params);

  beforeAll(async () => {
    db = await startTestDatabase();
    testApp = await startImportingApp(db.url);
    await adminClient(testApp, db.prisma);
    await seedTemplate(db.prisma);
    admin = await UploadClient.signIn(testApp, 'admin@innovogroup.com');
    await importFile(admin, 'i800', msWorkbook('i800', msSampleRows()));
    projectId = (await db.prisma.project.findFirstOrThrow({ where: { code: 'i800' } })).id;
  }, 180_000);
  afterAll(async () => {
    await testApp?.close();
    await db?.stop();
  });

  const states = async () =>
    Object.fromEntries((await q<{ s: string; n: number }>(`SELECT revision_state::text AS s, count(*)::int AS n FROM submittal_rows
      WHERE project_id = $1::uuid AND removed_at IS NULL GROUP BY 1 ORDER BY 1`, [projectId])).map((r) => [r.s, r.n]));
  const kpiTotal = async () =>
    (await q<{ n: number }>(`SELECT coalesce(sum(rows), 0)::int AS n FROM mv_kpi_latest WHERE project_id = $1::uuid`, [projectId]))[0]?.n;

  it('first sync: all 51 rows stored, L/S/X exactly as the domain rule, KPI view = live L rows', async () => {
    expect(await db.prisma.submittalRow.count({ where: { projectId } })).toBe(51);
    expect(await q(REVISION_RULE_VIOLATIONS)).toEqual([]);
    const s = await states();
    expect(s['L']).toBeGreaterThan(0);
    expect(s['S']).toBeGreaterThan(0);
    expect(await kpiTotal()).toBe(s['L']);
  });

  it('second sync: removed rows kept as soft-removed history, a dropped top revision hands L back, TR becomes X', async () => {
    await importFile(admin, 'i800', msWorkbook('i800', secondVersionRows()), 'i800-v2.xlsx');
    // Every row is kept: 51 + 1 new revision; 2 soft-removed (GEN-0002 and STR-0007 rev 2).
    expect(await db.prisma.submittalRow.count({ where: { projectId } })).toBe(52);
    const removed = await db.prisma.submittalRow.findMany({ where: { projectId, removedAt: { not: null } }, select: { submittalRef: true, rev: true } });
    expect(removed.map((r) => `${r.submittalRef}/${r.rev}`).sort()).toEqual(['iXXX-MS-GEN-0002/0', 'iXXX-MS-STR-0007/2']);
    expect(await q(REVISION_RULE_VIOLATIONS)).toEqual([]);
    const byRef = async (ref: string) =>
      (await db.prisma.submittalRow.findMany({ where: { projectId, submittalRef: ref, removedAt: null }, orderBy: { rev: 'asc' }, select: { rev: true, revisionState: true } }))
        .map((r) => `${r.rev}${r.revisionState}`);
    expect(await byRef('iXXX-MS-STR-0007')).toEqual(['0S', '1L']);
    expect(await byRef('iXXX-MS-STR-0010')).toEqual(['0S', '1X']);
    expect(await byRef('iXXX-MS-STR-0013')).toEqual(['0S', '1S', '2S', '3L']);
    expect(await kpiTotal()).toBe((await states())['L']);
  });

  it('one active unified log per project and log type; the replaced file is superseded, not deleted', async () => {
    const files = await db.prisma.sourceFile.findMany({ where: { projectId }, orderBy: { createdAt: 'asc' }, select: { status: true, source: true } });
    expect(files.map((f) => f.status)).toEqual(['SUPERSEDED', 'ACTIVE']);
    const duplicates = await q(`SELECT project_id, log_type FROM source_files WHERE source = 'UNIFIED' AND status = 'ACTIVE'
      AND project_id IS NOT NULL GROUP BY 1, 2 HAVING count(*) > 1`);
    expect(duplicates).toEqual([]);
    // Each row belongs to the file it was last synced from; live rows all to the active file.
    const stray = await q(`SELECT r.id FROM submittal_rows r JOIN source_files f ON f.id = r.source_file_id
      WHERE r.project_id = $1::uuid AND r.removed_at IS NULL AND f.status <> 'ACTIVE'`, [projectId]);
    expect(stray).toEqual([]);
  });

  it('the same file again changes nothing (idempotent on the (project, row key) upsert key)', async () => {
    const before = await q<{ id: string; updated_at: Date }>(`SELECT id, updated_at FROM submittal_rows WHERE project_id = $1::uuid ORDER BY id`, [projectId]);
    await importFile(admin, 'i800', msWorkbook('i800', secondVersionRows()), 'i800-v2-again.xlsx');
    const after = await q<{ id: string; updated_at: Date }>(`SELECT id, updated_at FROM submittal_rows WHERE project_id = $1::uuid ORDER BY id`, [projectId]);
    expect(after.map((r) => r.id)).toEqual(before.map((r) => r.id));
    const keys = await q(`SELECT row_key FROM submittal_rows GROUP BY project_id, row_key HAVING count(*) > 1`);
    expect(keys).toEqual([]);
    expect(await q(REVISION_RULE_VIOLATIONS)).toEqual([]);
  });

  it('the KPI materialized views equal a fresh aggregation of the effective rows (no stale refresh)', async () => {
    const drift = await q(`
      SELECT 'latest' AS view, * FROM (
        (SELECT project_id, log_type, discipline, group_name, subcontractor, status, rows FROM mv_kpi_latest
         EXCEPT SELECT e.project_id, e.log_type, coalesce(e.discipline, ''), coalesce(e.group_name, ''), coalesce(e.subcontractor, ''),
           coalesce(e.status, ''), count(*)::int FROM v_submittal_effective e WHERE e.revision_state = 'L' GROUP BY 1, 2, 3, 4, 5, 6)
        UNION ALL
        (SELECT e.project_id, e.log_type, coalesce(e.discipline, ''), coalesce(e.group_name, ''), coalesce(e.subcontractor, ''),
           coalesce(e.status, ''), count(*)::int FROM v_submittal_effective e WHERE e.revision_state = 'L' GROUP BY 1, 2, 3, 4, 5, 6
         EXCEPT SELECT project_id, log_type, discipline, group_name, subcontractor, status, rows FROM mv_kpi_latest)) d`);
    expect(drift).toEqual([]);
    const monthly = await q<{ n: number }>(`SELECT count(*)::int AS n FROM mv_kpi_monthly WHERE project_id = $1::uuid`, [projectId]);
    expect(monthly[0]?.n).toBeGreaterThan(0);
  });
});
