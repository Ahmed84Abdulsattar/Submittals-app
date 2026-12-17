import { CorrectionPageSchema, CorrectionSchema, SubmittalSchema, type Correction } from '@innovo/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TransactionRunner } from '../../src/database';
import { PrismaAuditTrail } from '../../src/modules/submittals/infrastructure/prisma-support.repositories';
import { AUDIT_TRAIL, type AuditEntry } from '../../src/modules/submittals/application/ports';
import { CorrectionConflictRaised, SubmittalLog, type ApplySyncResult } from '../../src/modules/submittals';
import { EVENT_BUS, type EventBus } from '../../src/platform/events';
import { APP_CONFIG, type AppConfig } from '../../src/platform/config';
import { CreateCorrectionUseCase } from '../../src/modules/submittals/application/create-correction';
import { CorrectionDecisions } from '../../src/modules/submittals/application/decide-correction';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { record, startHarness, type Client, type Harness } from './support';
import { asSystem } from '../db/system-actor';

const REASON = 'The consultant stamp was read from the wrong transmittal.';

/** Technical Manager corrections (ADR-0012) against real PostgreSQL: permission, effective values, audit, reconciliation. */
describe('submittals corrections (HTTP, PostgreSQL)', () => {
  let db: TestDatabase;
  let h: Harness;
  let tm: Client;
  let tmId = '';
  let engineer: Client;
  let log: SubmittalLog;
  const audit = { failing: false };
  const conflictEvents: string[] = [];
  const base = () => `/projects/${h.projectId}`;

  const sync = (records: ReturnType<typeof record>[]): Promise<ApplySyncResult> =>
    log.applySync({ projectId: h.projectId, logType: 'SD', source: 'UNIFIED', sourceFileId: h.fileId, syncRunId: crypto.randomUUID(), records });
  /** What the Excel file holds now: a patch stays for the following syncs, as a real file would. */
  const excelState = { ur: {}, coded: {}, plain: {} };
  const all = (patch: { ur?: object; coded?: object; plain?: object } = {}) => {
    Object.assign(excelState.ur, patch.ur);
    Object.assign(excelState.coded, patch.coded);
    Object.assign(excelState.plain, patch.plain);
    return [
      record({ submittalRef: 'SD-010', dateSubmitted: '2026-09-01', ...excelState.ur }),
      record({ submittalRef: 'SD-011', dateSubmitted: '2026-09-01', consultantCode: 'C', overdueDays: 5, remarks: 'old', ...excelState.coded }),
      record({ submittalRef: 'SD-012', dateSubmitted: '2026-09-01', remarks: 'excel text', ...excelState.plain }),
    ];
  };

  const rowId = async (ref: string): Promise<string> =>
    (await db.prisma.submittalRow.findFirstOrThrow({ where: { projectId: h.projectId, submittalRef: ref }, select: { id: true } })).id;
  const row = async (ref: string) => SubmittalSchema.parse((await tm.get(`${base()}/submittals/${await rowId(ref)}`)).body);
  const correct = async (ref: string, field: string, value: unknown, reason = REASON) =>
    tm.post(`${base()}/submittals/${await rowId(ref)}/corrections`, { field, value, reason });
  const created = async (ref: string, field: string, value: unknown): Promise<Correction> => {
    const reply = await correct(ref, field, value);
    expect(reply.status).toBe(201);
    return CorrectionSchema.parse(reply.body);
  };
  const overridesOf = async (ref: string) =>
    (await db.prisma.submittalRow.findFirstOrThrow({ where: { projectId: h.projectId, submittalRef: ref } })).overrides;

  beforeAll(async () => {
    db = await startTestDatabase();
    h = await startHarness(db.url, db.prisma, {
      configure: (builder) =>
        builder.overrideProvider(AUDIT_TRAIL).useFactory({
          inject: [TransactionRunner],
          factory: (tx: TransactionRunner) => {
            const real = new PrismaAuditTrail(tx);
            return { append: (entries: readonly AuditEntry[]) => (audit.failing ? Promise.reject(new TypeError('audit down')) : real.append(entries)) };
          },
        }),
    });
    ({ client: tm, id: tmId } = await h.user('TECHNICAL_MANAGER'));
    engineer = (await h.user('ENGINEER')).client;
    log = asSystem(h.app.get(SubmittalLog));
    h.app.get<EventBus>(EVENT_BUS).subscribe(CorrectionConflictRaised, (e) => void conflictEvents.push(e.payload.field));
    await sync(all());
  });
  afterAll(async () => {
    await h?.close();
    await db?.stop();
  });

  it('is for the Technical Manager only: everyone else gets 403 FORBIDDEN', async () => {
    const id = await rowId('SD-010');
    const body = { field: 'consultantCode', value: 'A', reason: REASON };
    for (const client of [engineer, h.admin, (await h.user('VIEWER')).client])
      expect((await client.post(`${base()}/submittals/${id}/corrections`, body)).body).toMatchObject({ code: 'FORBIDDEN' });
  });

  it('refuses a missing reason, identity and calculated fields, bad values and unknown rows', async () => {
    for (const reason of ['', 'short']) expect((await correct('SD-010', 'remarks', 'x', reason)).body).toMatchObject({ code: 'VALIDATION_FAILED' });
    for (const field of ['submittalRef', 'rev', 'status', 'revisionState', 'dueDate', 'discipline', 'manufacturer'])
      expect((await correct('SD-010', field, 'x')).body, field).toMatchObject({ code: 'FIELD_NOT_CORRECTABLE' });
    expect((await correct('SD-010', 'dateReturned', 'yesterday')).body).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect((await tm.post(`${base()}/submittals/${crypto.randomUUID()}/corrections`, { field: 'remarks', value: 'x', reason: REASON })).status).toBe(404);
  });

  it('applies the correction to the row, its status and the views, keeping the Excel value stored and audited', async () => {
    const c = await created('SD-010', 'consultantCode', 'a');
    expect(c).toMatchObject({ status: 'ACTIVE', field: 'consultantCode', excelValue: null, correctedValue: 'A', reason: REASON, createdBy: { id: tmId } });
    const effective = await row('SD-010');
    expect(effective).toMatchObject({ consultantCode: 'A', status: 'A', correctedInApp: true });
    expect(effective.corrections).toEqual([{ id: c.id, field: 'consultantCode', excelValue: null, correctedValue: 'A', status: 'ACTIVE' }]);
    const stored = await db.prisma.submittalRow.findFirstOrThrow({ where: { submittalRef: 'SD-010' } });
    expect([stored.consultantCode, stored.overrides, stored.status]).toEqual([null, { consultantCode: 'A' }, 'A']);
    const view = await db.prisma.$queryRawUnsafe<{ consultant_code: string }[]>(`SELECT consultant_code FROM v_submittal_effective WHERE submittal_ref = 'SD-010'`);
    expect(view[0]?.consultant_code).toBe('A');
    const trail = CorrectionPageSchema.parse((await tm.get(`${base()}/submittals/${effective.id}/corrections`)).body);
    expect(trail.items.map((i) => i.id)).toEqual([c.id]);
    const entry = await db.prisma.auditLog.findFirstOrThrow({ where: { entityId: c.id, action: 'correction.created' } });
    expect([entry.actorId, entry.reason, entry.projectId]).toEqual([tmId, REASON, h.projectId]);
  });

  it('replaces an open correction of the same field, closing the earlier one', async () => {
    const first = (await db.prisma.correction.findFirstOrThrow({ where: { field: 'consultantCode', status: 'ACTIVE' } })).id;
    const second = await created('SD-010', 'consultantCode', 'B');
    const old = await db.prisma.correction.findUniqueOrThrow({ where: { id: first } });
    expect([old.status, old.resolutionReason]).toEqual(['WITHDRAWN', 'Replaced by a newer correction.']);
    expect(await overridesOf('SD-010')).toEqual({ consultantCode: 'B' });
    expect((await row('SD-010')).status).toBe('B');
    expect(second.status).toBe('ACTIVE');
  });

  it('withdraws a correction (reason required) and uses the Excel value again; a second withdrawal is a 409', async () => {
    const open = await db.prisma.correction.findFirstOrThrow({ where: { status: 'ACTIVE', submittal: { submittalRef: 'SD-010' } } });
    expect((await tm.post(`${base()}/corrections/${open.id}/withdraw`, { reason: 'short' })).body).toMatchObject({ code: 'VALIDATION_FAILED' });
    const done = CorrectionSchema.parse((await tm.post(`${base()}/corrections/${open.id}/withdraw`, { reason: 'Wrong row, withdrawing this.' })).body);
    expect(done).toMatchObject({ status: 'WITHDRAWN', resolutionReason: 'Wrong row, withdrawing this.', resolvedBy: { id: tmId } });
    expect(await row('SD-010')).toMatchObject({ status: 'UR', correctedInApp: false });
    expect(await overridesOf('SD-010')).toEqual({});
    expect((await tm.post(`${base()}/corrections/${open.id}/withdraw`, { reason: 'Wrong row, once more.' })).body).toMatchObject({ code: 'CONFLICT' });
    expect((await tm.post(`${base()}/corrections/${crypto.randomUUID()}/withdraw`, { reason: 'Does not exist at all.' })).status).toBe(404);
  });

  it('writes the correction, the overrides, the computed columns and the audit entry in ONE transaction', async () => {
    audit.failing = true;
    expect((await correct('SD-012', 'remarks', 'half done')).status).toBe(500);
    audit.failing = false;
    expect(await db.prisma.correction.count({ where: { submittal: { submittalRef: 'SD-012' } } })).toBe(0);
    expect(await overridesOf('SD-012')).toEqual({});
    expect((await row('SD-012')).remarks).toBe('excel text');
  });

  it('refuses a correction that puts the date returned before the date submitted, whichever of the two it changes', async () => {
    const early = await correct('SD-012', 'dateReturned', '2026-08-31');
    expect(early.status).toBe(400);
    expect(early.body).toMatchObject({ code: 'VALIDATION_FAILED', errors: [{ code: 'RETURNED_BEFORE_SUBMITTED' }] });
    const returned = await created('SD-012', 'dateReturned', '2026-09-20');
    expect((await correct('SD-012', 'dateSubmitted', '2026-09-21')).body).toMatchObject({ errors: [{ code: 'RETURNED_BEFORE_SUBMITTED' }] });
    expect(await row('SD-012')).toMatchObject({ dateSubmitted: '2026-09-01', dateReturned: '2026-09-20' });
    // Back to the Excel for the tests below.
    expect((await tm.post(`${base()}/corrections/${returned.id}/withdraw`, { reason: 'Only to check the dates.' })).status).toBe(200);
  });

  it('can correct Overdue Days, which Excel only gives as a value', async () => {
    await created('SD-011', 'overdueDays', 0);
    expect(await row('SD-011')).toMatchObject({ overdueDays: 0, overdueSource: 'EXCEL', correctedInApp: true });
  });

  it('resolves a correction automatically when Excel now holds the corrected value', async () => {
    await created('SD-010', 'consultantCode', 'B');
    const result = await sync(all({ ur: { consultantCode: 'B' } }));
    expect(result).toMatchObject({ changed: 1, correctionsResolved: 1, conflicts: [] });
    const resolved = await db.prisma.correction.findFirstOrThrow({ where: { submittal: { submittalRef: 'SD-010' }, status: 'RESOLVED' } });
    expect(resolved.resolution).toBe('AUTO_MATCHED');
    expect(await overridesOf('SD-010')).toEqual({});
    expect(await row('SD-010')).toMatchObject({ status: 'B', correctedInApp: false });
  });

  it('keeps the correction in effect when Excel changes the field, and lists it for the Technical Manager to decide', async () => {
    const c = await created('SD-012', 'remarks', 'TM text');
    const result = await sync(all({ plain: { remarks: 'Excel changed' } }));
    expect(result).toMatchObject({ changed: 1, correctionsInConflict: 1 });
    expect(result.conflicts).toEqual([
      { correctionId: c.id, submittalRowId: await rowId('SD-012'), field: 'remarks', rowKey: 'SD|UNIFIED|SD-012|0', sourceRow: 5, excelOld: 'excel text', excelNew: 'Excel changed', correctionValue: 'TM text' },
    ]);
    await log.announce({ projectId: h.projectId, syncRunId: crypto.randomUUID() }, result);
    expect(conflictEvents).toEqual(['remarks']);
    expect(await row('SD-012')).toMatchObject({ remarks: 'TM text', correctedInApp: true });
    const review = CorrectionPageSchema.parse((await tm.get(`${base()}/corrections?status=CONFLICT`)).body);
    expect(review.items).toMatchObject([{ id: c.id, status: 'CONFLICT', conflictExcelValue: 'Excel changed', correctedValue: 'TM text' }]);
    expect((await engineer.get(`${base()}/corrections?status=CONFLICT`)).body).toMatchObject({ code: 'FORBIDDEN' });
    expect((await engineer.get(`${base()}/corrections`)).status).toBe(200);
    expect((await correct('SD-012', 'remarks', 'another')).body).toMatchObject({ code: 'CONFLICT' });
  });

  it('keeps a correction in conflict: it stays ACTIVE against the new Excel value and does not conflict again', async () => {
    const c = await db.prisma.correction.findFirstOrThrow({ where: { status: 'CONFLICT' } });
    expect((await tm.post(`${base()}/corrections/${c.id}/resolve`, { decision: 'KEEP_CORRECTION' })).status).toBe(200);
    const kept = await db.prisma.correction.findUniqueOrThrow({ where: { id: c.id } });
    expect([kept.status, kept.excelValue, kept.conflictExcelValue]).toEqual(['ACTIVE', 'Excel changed', null]);
    expect(await sync(all())).toMatchObject({ changed: 0, correctionsInConflict: 0 });
    expect((await row('SD-012')).remarks).toBe('TM text');
  });

  it('accepts Excel in a later conflict: the correction stops applying (ACCEPT_EXCEL)', async () => {
    await sync(all({ plain: { remarks: 'Excel again' } }));
    const c = await db.prisma.correction.findFirstOrThrow({ where: { status: 'CONFLICT' } });
    const done = CorrectionSchema.parse((await tm.post(`${base()}/corrections/${c.id}/resolve`, { decision: 'ACCEPT_EXCEL', reason: 'Excel is right' })).body);
    expect(done).toMatchObject({ status: 'RESOLVED', resolution: 'ACCEPT_EXCEL', resolutionReason: 'Excel is right' });
    expect(await row('SD-012')).toMatchObject({ remarks: 'Excel again', correctedInApp: false });
    expect((await tm.post(`${base()}/corrections/${c.id}/resolve`, { decision: 'KEEP_CORRECTION' })).body).toMatchObject({ code: 'CONFLICT' });
  });

  it('never conflicts on Overdue Days; it resolves once the row is returned in Excel', async () => {
    expect(await sync(all({ coded: { overdueDays: 9 } }))).toMatchObject({ changed: 1, correctionsInConflict: 0, correctionsResolved: 0 });
    expect(await row('SD-011')).toMatchObject({ overdueDays: 0, correctedInApp: true });
    expect(await sync(all({ coded: { overdueDays: 9, dateReturned: '2026-10-10' } }))).toMatchObject({ correctionsResolved: 1 });
    expect(await row('SD-011')).toMatchObject({ overdueDays: 9, correctedInApp: false });
  });

  it('keeps the corrections of a row that leaves the file, and applies them again when it returns', async () => {
    const c = await created('SD-012', 'remarks', 'TM text again');
    expect(await sync(all().slice(0, 2))).toMatchObject({ removed: 1 });
    expect((await db.prisma.correction.findUniqueOrThrow({ where: { id: c.id } })).status).toBe('ACTIVE');
    expect((await correct('SD-012', 'remarks', 'on a removed row')).body).toMatchObject({ code: 'CONFLICT' });
    await sync(all());
    expect(await row('SD-012')).toMatchObject({ remarks: 'TM text again', correctedInApp: true });
  });

  it('refuses every write when ALLOW_LOG_EDITS is false, while corrections in effect stay and reads work', async () => {
    const config = h.app.get<AppConfig>(APP_CONFIG);
    /** The kill switch is a deployment setting (frozen config); the tests swap the copy the use cases hold. */
    const holders = [h.app.get(CreateCorrectionUseCase), h.app.get(CorrectionDecisions)] as unknown as { config: AppConfig }[];
    const setLogEdits = (allowLogEdits: boolean) => holders.forEach((u) => void (u.config = { ...config, allowLogEdits }));
    const open = await db.prisma.correction.findFirstOrThrow({ where: { status: 'ACTIVE', submittal: { submittalRef: 'SD-012' } } });
    setLogEdits(false);
    try {
      for (const reply of [
        await correct('SD-010', 'remarks', 'off'),
        await tm.post(`${base()}/corrections/${open.id}/withdraw`, { reason: 'Switched off anyway.' }),
        await tm.post(`${base()}/corrections/${open.id}/resolve`, { decision: 'ACCEPT_EXCEL' }),
      ]) {
        expect(reply.status).toBe(403);
        expect(reply.body).toMatchObject({ code: 'LOG_EDITS_DISABLED' });
      }
      expect(await row('SD-012')).toMatchObject({ remarks: 'TM text again', correctedInApp: true });
      expect((await tm.get(`${base()}/corrections`)).status).toBe(200);
      const comment = await engineer.post(`${base()}/submittals/${await rowId('SD-010')}/comments`, { body: 'Still allowed' });
      expect(comment.status).toBe(201);
    } finally {
      setLogEdits(true);
    }
  });
});
