import pg from 'pg';
import type { ConsultantCode } from '@innovo/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SubmittalLog, type ApplySyncResult } from '../../src/modules/submittals';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { asSystem } from '../db/system-actor';
import { record, startHarness, type Client, type Harness } from '../submittals/support';
import { Gate } from './gate';

/**
 * "Database testing / transaction consistency" (D63): a Technical Manager correction and a sync of the same row
 * at the same time (ADR-0012). The interleavings are forced with a test gate (gate.ts), not left to chance.
 *
 * Regression tests of D63-C1 / D63-C2 (found by these tests, fixed 26 Nov 2026, docs/testing/database/report.md):
 *   C1 lost conflict: a correction did not serialise with the sync of its project + log, so a correction written
 *      against the pre-sync Excel value stayed ACTIVE after the sync changed that value (no CONFLICT for the TM).
 *   C2 deadlock: replacing an open correction while a sync reconciled it took the two row locks in opposite order.
 *   Fix (application, no schema change): the correction use cases and ApplySync take the sync's advisory lock
 *   (`sync:<projectId>:<logType>`) before any row lock; the second transaction now waits on it (gate.ts counts that).
 */
const REASON = 'Consultant stamp read from the wrong transmittal.';
const SYNC_WRITES_ROW = `CREATE TRIGGER dbt_gate BEFORE UPDATE ON submittal_rows FOR EACH ROW
  WHEN (NEW.last_sync_run_id IS DISTINCT FROM OLD.last_sync_run_id) EXECUTE FUNCTION dbt_gate()`;
const CORRECTION_INSERT = `CREATE TRIGGER dbt_gate BEFORE INSERT ON corrections FOR EACH ROW EXECUTE FUNCTION dbt_gate()`;

describe('transaction consistency: a correction and a sync of the same row at the same time (D63)', () => {
  let db: TestDatabase;
  let h: Harness;
  let tm: Client;
  let log: SubmittalLog;
  let outside: pg.Client;
  let gate: Gate;
  let excelCode: ConsultantCode = 'C';

  const sync = (): Promise<ApplySyncResult> =>
    log.applySync({
      projectId: h.projectId, logType: 'SD', source: 'UNIFIED', sourceFileId: h.fileId, syncRunId: crypto.randomUUID(),
      records: [
        record({ submittalRef: 'SD-010', dateSubmitted: '2026-09-01' }),
        record({ submittalRef: 'SD-011', dateSubmitted: '2026-09-01', consultantCode: excelCode }),
      ],
    });
  const row = () => db.prisma.submittalRow.findFirstOrThrow({ where: { projectId: h.projectId, submittalRef: 'SD-011' } });
  const correct = async (value: string) =>
    tm.post(`/projects/${h.projectId}/submittals/${(await row()).id}/corrections`, { field: 'consultantCode', value, reason: REASON });

  beforeAll(async () => {
    db = await startTestDatabase();
    h = await startHarness(db.url, db.prisma);
    tm = (await h.user('TECHNICAL_MANAGER')).client;
    log = asSystem(h.app.get(SubmittalLog));
    outside = new pg.Client({ connectionString: db.ownerUrl });
    await outside.connect();
    gate = await Gate.install(db.prisma, outside);
    await sync();
  }, 180_000);
  afterAll(async () => {
    await outside?.end();
    await h?.close();
    await db?.stop();
  });
  beforeEach(async () => {
    // Every case starts without open corrections (owner connection: corrections allow status changes).
    await db.prisma.$executeRawUnsafe(`UPDATE corrections SET status = 'WITHDRAWN' WHERE status IN ('ACTIVE', 'CONFLICT')`);
    await db.prisma.$executeRawUnsafe(`UPDATE submittal_rows SET overrides = '{}'`);
  });

  /**
   * ADR-0012 after both committed: (1) the row's overrides copy equals its open corrections; (2) an ACTIVE correction was
   * made against the Excel value the row holds now; if Excel changed under it, the correction must be in CONFLICT.
   */
  async function problems(): Promise<string[]> {
    const r = await row();
    const open = await db.prisma.correction.findMany({ where: { submittalId: r.id, status: { in: ['ACTIVE', 'CONFLICT'] } } });
    const found: string[] = [];
    const expected = Object.fromEntries(open.map((c) => [c.field, c.correctedValue]));
    if (JSON.stringify(r.overrides) !== JSON.stringify(expected)) found.push(`overrides ${JSON.stringify(r.overrides)} != ${JSON.stringify(expected)}`);
    for (const c of open.filter((x) => x.status === 'ACTIVE')) {
      if (c.excelValue !== r.consultantCode) found.push(`ACTIVE correction made against "${String(c.excelValue)}", Excel now "${String(r.consultantCode)}", no CONFLICT`);
    }
    return found;
  }

  it('control (no overlap): correction, then a sync that changes the corrected field -> CONFLICT', async () => {
    expect((await correct('A')).status).toBe(201);
    excelCode = excelCode === 'B' ? 'D' : 'B';
    await sync();
    expect(await problems()).toEqual([]);
    expect((await db.prisma.correction.findFirstOrThrow({ where: { status: { in: ['ACTIVE', 'CONFLICT'] } } })).status).toBe('CONFLICT');
  });

  it('a correction of ANOTHER field while the sync holds the row: both commit, overrides stay consistent', async () => {
    excelCode = excelCode === 'B' ? 'D' : 'B';
    const [, reply] = await gate.interleave(SYNC_WRITES_ROW, () => sync(), async () =>
      tm.post(`/projects/${h.projectId}/submittals/${(await row()).id}/corrections`, { field: 'remarks', value: 'fixed', reason: REASON }));
    expect(reply.status).toBe(201);
    const r = await row();
    expect(r.overrides).toEqual({ remarks: 'fixed' });
    expect(r.consultantCode).toBe(excelCode);
  });

  it('C1a: sync first, correction of the changed field while the sync holds the row -> CONFLICT or new baseline', async () => {
    excelCode = excelCode === 'B' ? 'D' : 'B';
    const [, reply] = await gate.interleave(SYNC_WRITES_ROW, () => sync(), () => correct('A'));
    expect(reply.status).toBe(201);
    expect(await problems()).toEqual([]);
  });

  it('C1b: correction reads the row, the sync changes the field and commits, then the correction is written', async () => {
    excelCode = excelCode === 'B' ? 'D' : 'B';
    const [reply] = await gate.interleave(CORRECTION_INSERT, () => correct('A'), () => sync());
    expect(reply.status).toBe(201);
    expect(await problems()).toEqual([]);
  });

  it('C2: replacing an open correction while the sync reconciles it -> both commit, no deadlock', async () => {
    expect((await correct('A')).status).toBe(201);
    excelCode = excelCode === 'B' ? 'D' : 'B';
    const [reply] = await gate.interleave(CORRECTION_INSERT, () => correct('E'), () => sync());
    expect(reply.status).toBe(201);
  });

  it('whatever the interleaving, the data never breaks the database rules (one open correction per field, no orphans)', async () => {
    const open = await db.prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM (SELECT submittal_id, field FROM corrections
      WHERE status IN ('ACTIVE', 'CONFLICT') GROUP BY 1, 2 HAVING count(*) > 1) d`);
    expect(open[0]?.n).toBe(0);
    const audit = await db.prisma.auditLog.count({ where: { action: { startsWith: 'correction.' } } });
    expect(audit).toBeGreaterThan(0);
  });
});
