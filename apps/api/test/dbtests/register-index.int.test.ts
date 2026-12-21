import { compareSortKeys, sortKeyOf } from '@innovo/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createPrismaClient,
  deleteRegisterRows,
  kpiDigestsOf,
  logVersionsOf,
  registerFilterValuesOf,
  registerHashesOf,
  registerIds,
  registerPage,
  registerStampsOf,
  upsertRegisterLog,
  upsertRegisterRows,
  type DbClient,
  type LogType,
  type RegisterLogRecord,
} from '../../src/database';
import { createProject } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { indexRecord, noFilter, nth, projectWithRows } from './register-fixtures';

/**
 * The register index tables and their write SQL (ADR-0029 sections 1, 2 and 8; migration 20261225100000): values are
 * stored as given, a stored hash is not written again, deletes and cascades, the stamp of a log read in the statement
 * that stores it, and row-level security on the runtime login. Runs only in a machine slot (integration).
 */
describe('register index writes and stamps', () => {
  let db: TestDatabase;
  let p1: { projectId: string; rowIds: string[] };
  let p2: { projectId: string; rowIds: string[] };

  beforeAll(async () => {
    db = await startTestDatabase();
  }, 180_000);
  afterAll(async () => {
    await db?.stop();
  });
  beforeEach(async () => {
    await db.reset();
    p1 = await projectWithRows(db.prisma, 3);
    p2 = await projectWithRows(db.prisma, 1);
  });

  const log = (projectId: string, logType: LogType = 'SD', values: Partial<RegisterLogRecord> = {}): RegisterLogRecord => ({
    projectId, logType, settingsHash: 's1', businessDay: '2026-12-18', rulesRevision: 1,
    filterValues: { disciplines: ['Structural', 'MEP’s'] }, rowCount: 3, kpiDigest: { tally: { rows: 3 } }, digestRevision: 1,
    ...values,
  });
  const day = (value: Date | null) => value?.toISOString().slice(0, 10) ?? null;

  it('stores every value as given; a row with its stored hash is left as it is, a new hash replaces it', async () => {
    const id = nth(p1.rowIds, 0);
    const full = indexRecord(id, p1.projectId, {
      status: 'A', statusSort: 'a', submittalRefSort: 'r-1', refKey: 'R-1', rev: 2, subcontractorSort: 'Acme’s',
      disciplineKey: 'str', subcontractorKeys: ['acme', 'acmes'], location1Key: 'p01', location3Key: 'z',
      rangeDate: '2026-10-01', dateSubmitted: '2026-10-01', dueDate: '2026-10-15', daysUnderReview: 4, overdueDays: 3,
      overdueAgeDays: 3, lateVsPlan: true, lookAhead: ['14', '28'], searchValues: ['r-1', 'شركة "x", y \u{1F6A7}'],
    });
    await upsertRegisterRows(db.prisma, [full]);
    const stored = await db.prisma.registerRow.findUniqueOrThrow({ where: { id } });
    expect({
      ...stored, rangeDate: day(stored.rangeDate), dateSubmitted: day(stored.dateSubmitted), dueDate: day(stored.dueDate),
      plannedSubmissionDate: day(stored.plannedSubmissionDate), dateReturned: day(stored.dateReturned),
    }).toEqual(full);
    expect(await registerHashesOf(db.prisma, p1.projectId, 'SD')).toEqual([{ id, contentHash: full.contentHash }]);

    await upsertRegisterRows(db.prisma, [{ ...full, status: 'C' }]);
    expect((await db.prisma.registerRow.findUniqueOrThrow({ where: { id } })).status).toBe('A');
    await upsertRegisterRows(db.prisma, [{ ...full, status: 'C', subcontractorKeys: [], contentHash: 'h2' }]);
    const replaced = await db.prisma.registerRow.findUniqueOrThrow({ where: { id } });
    expect([replaced.status, replaced.subcontractorKeys, replaced.contentHash]).toEqual(['C', [], 'h2']);
  });

  it('stores real sort keys (separators and ranks below "0") and orders them as compareSortKeys does (ADR-0029 R1)', async () => {
    const refs = ['A-1', 'A_1', 'A 1', 'A1', 'a-1', 'É-1', 'Á-1'];
    const { projectId, rowIds } = await projectWithRows(db.prisma, refs.length);
    const keyed = refs.map((ref, n) => ({ ref, id: nth(rowIds, n), key: sortKeyOf(ref) ?? expect.fail(`no key for ${ref}`) }));
    await upsertRegisterRows(db.prisma, keyed.map((r) => indexRecord(r.id, projectId, { submittalRefSort: r.key, refKey: r.ref })));
    const stored = await db.prisma.registerRow.findMany({ where: { projectId }, select: { id: true, submittalRefSort: true } });
    expect(new Map(stored.map((r) => [r.id, r.submittalRefSort]))).toEqual(new Map(keyed.map((r) => [r.id, r.key])));

    const refOf = new Map(keyed.map((r) => [r.id, r.ref]));
    const inSql = (await registerIds(db.prisma, noFilter([projectId]), { field: 'submittalRef', direction: 'asc' })).map((id) => refOf.get(id));
    expect(inSql).toEqual([...keyed].sort((a, b) => compareSortKeys(a.key, b.key)).map((r) => r.ref));
    expect(inSql).toEqual(['A 1', 'A_1', 'a-1', 'A-1', 'Á-1', 'A1', 'É-1']);
    const desc = (await registerIds(db.prisma, noFilter([projectId]), { field: 'submittalRef', direction: 'desc' })).map((id) => refOf.get(id));
    expect(desc).toEqual([...inSql].reverse());
  });

  it('deletes the ids given; a deleted submittal row and a deleted project take their index with them', async () => {
    await deleteRegisterRows(db.prisma, []);
    await upsertRegisterRows(db.prisma, p1.rowIds.map((id) => indexRecord(id, p1.projectId)));
    await deleteRegisterRows(db.prisma, [nth(p1.rowIds, 0)]);
    expect((await registerHashesOf(db.prisma, p1.projectId, 'SD')).map((h) => h.id).sort()).toEqual(p1.rowIds.slice(1).sort());
    await db.prisma.submittalRow.delete({ where: { id: nth(p1.rowIds, 1) } });
    expect((await registerHashesOf(db.prisma, p1.projectId, 'SD')).map((h) => h.id)).toEqual([p1.rowIds[2]]);

    const bare = await createProject(db.prisma);
    await upsertRegisterLog(db.prisma, log(bare.id));
    await db.prisma.project.delete({ where: { id: bare.id } });
    expect(await db.prisma.registerLog.count({ where: { projectId: bare.id } })).toBe(0);
  });

  it('stamps the version read in the same statement; a later write to the rows makes the log stale', async () => {
    const version = await upsertRegisterLog(db.prisma, log(p1.projectId));
    expect([version]).toEqual((await logVersionsOf(db.prisma, [p1.projectId])).map((v) => v.version));
    expect(await registerStampsOf(db.prisma, [p1.projectId], 'SD')).toEqual([{
      projectId: p1.projectId, logType: 'SD', version, indexedVersion: version, settingsHash: 's1',
      businessDay: '2026-12-18', rulesRevision: 1, digestRevision: 1, hasKpiDigest: true,
    }]);
    await db.prisma.submittalRow.update({ where: { id: nth(p1.rowIds, 0) }, data: { remarks: 'changed' } });
    const stale = nth(await registerStampsOf(db.prisma, [p1.projectId], 'SD'), 0);
    expect(stale.indexedVersion).toBe(version);
    expect(stale.version).not.toBe(version);
    const again = await upsertRegisterLog(db.prisma, log(p1.projectId, 'SD', { settingsHash: 's2', rowCount: 2 }));
    expect(again).toBe(stale.version);
    const stored = await db.prisma.registerLog.findUniqueOrThrow({ where: { projectId_logType: { projectId: p1.projectId, logType: 'SD' } } });
    expect([stored.settingsHash, stored.rowCount, stored.filterValues]).toEqual(['s2', 2, { disciplines: ['Structural', 'MEP’s'] }]);
  });

  it('a log without rows is stamped 0; the scan (no filter) sees every log, stamped or not', async () => {
    const bare = await createProject(db.prisma);
    expect(await upsertRegisterLog(db.prisma, log(bare.id, 'MS'))).toBe('0');
    expect(await registerStampsOf(db.prisma, [bare.id], null)).toEqual([{
      projectId: bare.id, logType: 'MS', version: '0', indexedVersion: '0', settingsHash: 's1', businessDay: '2026-12-18',
      rulesRevision: 1, digestRevision: 1, hasKpiDigest: true,
    }]);
    const all = await registerStampsOf(db.prisma, null, null);
    const keyed = new Map(all.map((s) => [`${s.projectId}:${s.logType}`, s]));
    expect(all).toHaveLength(3);
    expect(keyed.get(`${p1.projectId}:SD`)).toMatchObject({
      indexedVersion: null, settingsHash: null, businessDay: null, digestRevision: null, hasKpiDigest: false,
    });
    expect(keyed.get(`${p2.projectId}:SD`)?.version).not.toBe('0');
    expect(await registerStampsOf(db.prisma, [p1.projectId], 'MS')).toEqual([]);
    expect(await registerStampsOf(db.prisma, [], null)).toEqual([]);
  });

  it('returns the filter values in the order of the asked projects', async () => {
    await upsertRegisterLog(db.prisma, log(p1.projectId, 'SD', { filterValues: { disciplines: ['one'] } }));
    await upsertRegisterLog(db.prisma, log(p2.projectId, 'SD', { filterValues: { disciplines: ['two'] } }));
    await upsertRegisterLog(db.prisma, log(p2.projectId, 'MS', { filterValues: { disciplines: ['three'] } }));
    const values = await registerFilterValuesOf(db.prisma, [p2.projectId, p1.projectId], 'SD');
    expect(values).toEqual([
      { projectId: p2.projectId, logType: 'SD', filterValues: { disciplines: ['two'] } },
      { projectId: p1.projectId, logType: 'SD', filterValues: { disciplines: ['one'] } },
    ]);
    expect((await registerFilterValuesOf(db.prisma, [p2.projectId], null)).map((v) => v.logType)).toEqual(['SD', 'MS']);
    expect(await registerFilterValuesOf(db.prisma, [], 'SD')).toEqual([]);
  });

  it('stores the KPI digest of a log (ADR-0030); no digest is SQL NULL and is left out of the read', async () => {
    const digest = { tally: { rows: 3, byStatus: { A: 2, UR: 1 } }, months: [['2026-10', 2, 1]], labels: ['Gulf Steel’s', 'شركة'] };
    await upsertRegisterLog(db.prisma, log(p1.projectId, 'SD', { kpiDigest: digest, digestRevision: 4 }));
    await upsertRegisterLog(db.prisma, log(p2.projectId, 'SD', { kpiDigest: null, digestRevision: 0 }));
    expect(await kpiDigestsOf(db.prisma, [p2.projectId, p1.projectId], 'SD')).toEqual([
      { projectId: p1.projectId, logType: 'SD', digestRevision: 4, kpiDigest: digest },
    ]);
    const stamps = await registerStampsOf(db.prisma, [p1.projectId, p2.projectId], 'SD');
    expect(stamps.map((s) => [s.projectId, s.digestRevision, s.hasKpiDigest]).sort()).toEqual(
      [[p1.projectId, 4, true], [p2.projectId, 0, false]].sort());
    expect(await db.prisma.$queryRaw`SELECT count(*)::int AS n FROM register_logs WHERE kpi_digest IS NULL`).toEqual([{ n: 1 }]);
    await upsertRegisterLog(db.prisma, log(p1.projectId, 'SD', { kpiDigest: undefined, digestRevision: 5 }));
    expect(await kpiDigestsOf(db.prisma, [p1.projectId], 'SD')).toEqual([]);
    expect(await kpiDigestsOf(db.prisma, [], 'SD')).toEqual([]);
  });

  it('a member reads, writes and stamps only the logs of their projects (row-level security, runtime login)', async () => {
    const user = await db.prisma.user.create({ data: { email: 'm@innovogroup.com', name: 'M', role: 'ENGINEER', passwordHash: 'x' } });
    await db.prisma.projectMember.create({ data: { projectId: p1.projectId, userId: user.id } });
    await upsertRegisterRows(db.prisma, [indexRecord(nth(p1.rowIds, 0), p1.projectId), indexRecord(nth(p2.rowIds, 0), p2.projectId)]);
    await upsertRegisterLog(db.prisma, log(p2.projectId));
    const app = createPrismaClient(db.url);
    const asMember = <T>(work: (tx: DbClient) => Promise<T>) =>
      app.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.user_id', ${user.id}, true)`;
        return work(tx);
      });
    try {
      await asMember(async (tx) => {
        const sort = { field: 'submittalRef', direction: 'asc' } as const;
        expect(await registerPage(tx, noFilter([p1.projectId, p2.projectId]), sort, { skip: 0, take: 50 }))
          .toEqual({ total: 1, ids: [p1.rowIds[0]] });
        expect(await upsertRegisterLog(tx, log(p1.projectId))).not.toBe('0');
        await upsertRegisterRows(tx, [indexRecord(nth(p1.rowIds, 0), p1.projectId, { contentHash: 'by-reader' })]);
        expect(await registerStampsOf(tx, null, null)).toHaveLength(1);
        expect(await registerFilterValuesOf(tx, [p1.projectId, p2.projectId], 'SD')).toHaveLength(1);
        await deleteRegisterRows(tx, [nth(p2.rowIds, 0)]);
      });
      await expect(asMember((tx) => upsertRegisterLog(tx, log(p2.projectId)))).rejects.toThrow();
      await expect(asMember((tx) => upsertRegisterRows(tx, [indexRecord(nth(p2.rowIds, 0), p2.projectId, { contentHash: 'x' })])))
        .rejects.toThrow();
    } finally {
      await app.$disconnect();
    }
    const p2Row = await db.prisma.registerRow.findUniqueOrThrow({ where: { id: nth(p2.rowIds, 0) } });
    expect(p2Row.contentHash).toBe(`h-${p2.rowIds[0]}`);
    expect((await db.prisma.registerRow.findUniqueOrThrow({ where: { id: nth(p1.rowIds, 0) } })).contentHash).toBe('by-reader');
  });
});
