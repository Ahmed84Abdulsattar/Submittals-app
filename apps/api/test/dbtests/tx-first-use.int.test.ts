import { UNIFIED_MS_V1, UNIFIED_SD_V1 } from '@innovo/importer';
import { buildUnifiedWorkbook, msSampleRows, sdSyntheticRows } from '@innovo/importer/fixtures';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { adminClient, type TestApp } from '../http/test-app';
import { startImportingApp } from '../importing/app';
import { UploadClient } from '../importing/uploads';
import { Gate } from './gate';

/**
 * "Database testing / transaction consistency" (performance test finding, 26 Nov): rows created on first use (template version, mapping
 * profile, project, the project's reference set and Lists) by imports running AT THE SAME TIME on a fresh database.
 * Before the fix the second one failed with 500 (P2002 template_versions_code_key: Prisma's upsert reads, then inserts).
 * Each case starts from an empty database WITHOUT a seeded template version, as the first day of production.
 */
type Log = 'SD' | 'MS';

const workbook = (code: string, log: Log): Uint8Array =>
  buildUnifiedWorkbook({
    profile: log === 'SD' ? UNIFIED_SD_V1 : UNIFIED_MS_V1,
    header: { name: `Tower ${code}`, code, client: 'C', consultant: 'K', mainContractor: 'M', reviewDaysRev0: 14, reviewDaysResubmission: 14 },
    rows: log === 'SD' ? sdSyntheticRows() : msSampleRows(),
  });

describe('transaction consistency: first-use rows created by concurrent first imports', () => {
  let db: TestDatabase;
  let testApp: TestApp;
  let admin: UploadClient;
  let outside: pg.Client;

  beforeAll(async () => {
    db = await startTestDatabase();
    testApp = await startImportingApp(db.url);
    outside = new pg.Client({ connectionString: db.ownerUrl });
    await outside.connect();
  }, 180_000);
  afterAll(async () => {
    await outside?.end();
    await testApp?.close();
    await db?.stop();
  });
  beforeEach(async () => {
    await db.reset();
    await adminClient(testApp, db.prisma);
    admin = await UploadClient.signIn(testApp, 'admin@innovogroup.com');
  });

  /** analyse every file first, then all commits at once (as several admins / the worker would). */
  async function commitTogether(files: readonly { code: string; log: Log }[]): Promise<{ status: number; body: unknown }[]> {
    const analysed = [];
    for (const f of files) analysed.push(await admin.upload('/imports/analyse', workbook(f.code, f.log), {}, `${f.code}-${f.log}.xlsx`));
    return Promise.all(analysed.map((a, i) => admin.send('post', `/imports/${String(a.body['uploadId'])}/commit`,
      { logType: files[i]?.log, projectCode: files[i]?.code, projectName: `Tower ${files[i]?.code ?? ''}` })));
  }

  const counts = async () => ({
    templateVersions: await db.prisma.templateVersion.count(),
    projects: await db.prisma.project.count(),
    activeFiles: await db.prisma.sourceFile.count({ where: { status: 'ACTIVE' } }),
    profiles: await db.prisma.mappingProfile.count(),
  });

  it('first imports of two NEW projects at once (SD and MS): both commit, one template version', async () => {
    const replies = await commitTogether([{ code: 'i840', log: 'SD' }, { code: 'i841', log: 'MS' }]);
    expect(replies.map((r) => r.status), JSON.stringify(replies.map((r) => r.body))).toEqual([202, 202]);
    expect(await counts()).toEqual({ templateVersions: 1, projects: 2, activeFiles: 2, profiles: 2 });
  });

  it('first imports of the SAME log of two new projects at once: one template version, one mapping profile', async () => {
    const replies = await commitTogether([{ code: 'i842', log: 'MS' }, { code: 'i843', log: 'MS' }, { code: 'i844', log: 'MS' }]);
    expect(replies.map((r) => r.status), JSON.stringify(replies.map((r) => r.body))).toEqual([202, 202, 202]);
    expect(await counts()).toEqual({ templateVersions: 1, projects: 3, activeFiles: 3, profiles: 1 });
  });

  it('the SD and MS first imports of ONE new project at once: one project, one reference set, both logs and all rows', async () => {
    const replies = await commitTogether([{ code: 'i845', log: 'SD' }, { code: 'i845', log: 'MS' }]);
    expect(replies.map((r) => r.status), JSON.stringify(replies.map((r) => r.body))).toEqual([202, 202]);
    expect(await counts()).toEqual({ templateVersions: 1, projects: 1, activeFiles: 2, profiles: 2 });
    const project = await db.prisma.project.findFirstOrThrow({ where: { code: 'i845' } });
    expect(await db.prisma.referenceSet.count({ where: { projectId: project.id } })).toBe(1);
    // The same two files imported one after the other into another project give the same rows per log.
    for (const log of ['SD', 'MS'] as const) expect((await commitTogether([{ code: 'i846', log }]))[0]?.status).toBe(202);
    const perLog = async (code: string) => Object.fromEntries((await db.prisma.submittalRow.groupBy({
      by: ['logType'], where: { project: { code } }, _count: true })).map((r) => [r.logType, r._count]));
    expect(await perLog('i845')).toEqual(await perLog('i846'));
    expect((await perLog('i845'))['MS']).toBe(msSampleRows().length);
    // The shared Lists of the project are one consistent copy (no duplicate groups / categories from the two writers).
    const dupes = await db.prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM (SELECT reference_set_id, name FROM categories
      GROUP BY 1, 2 HAVING count(*) > 1) d`);
    expect(dupes[0]?.n).toBe(0);
  });

  it('forced: a re-sync stops while it re-writes the project Lists, the other log re-syncs meanwhile: both commit', async () => {
    // Re-syncs: the project's reference set exists, so nothing but the Lists lock keeps the two writers apart.
    for (const log of ['SD', 'MS'] as const) expect((await commitTogether([{ code: 'i847', log }]))[0]?.status).toBe(202);
    // Only the FIRST writer of a category group stops (a sequence is not rolled back, so the second one never waits here).
    await db.prisma.$executeRawUnsafe('CREATE SEQUENCE IF NOT EXISTS dbt_once');
    await db.prisma.$executeRawUnsafe(`SELECT setval('dbt_once', 1, false)`);
    await db.prisma.$executeRawUnsafe('GRANT USAGE, UPDATE ON SEQUENCE dbt_once TO PUBLIC'); // the app runs as the runtime login
    const gate = await Gate.install(db.prisma, outside);
    await db.prisma.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION dbt_gate_once() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF nextval('dbt_once') = 1 THEN PERFORM pg_advisory_xact_lock_shared(4242); END IF; RETURN NEW; END $$`);
    const analysed: Awaited<ReturnType<UploadClient['upload']>>[] = [];
    for (const log of ['SD', 'MS'] as const) analysed.push(await admin.upload('/imports/analyse', workbook('i847', log), {}, `i847-${log}.xlsx`));
    const commit = (i: number, log: Log) => admin.send('post', `/imports/${String(analysed[i]?.body['uploadId'])}/commit`,
      { logType: log, projectCode: 'i847', projectName: 'Tower i847' });
    const [a, b] = await gate.interleave(
      'CREATE TRIGGER dbt_gate BEFORE INSERT ON category_groups FOR EACH ROW EXECUTE FUNCTION dbt_gate_once()',
      () => commit(0, 'SD'), () => commit(1, 'MS'));
    expect([a.status, b.status], JSON.stringify([a.body, b.body])).toEqual([202, 202]);
    expect(await db.prisma.sourceFile.count({ where: { status: 'ACTIVE', project: { code: 'i847' } } })).toBe(2);
  });
});
