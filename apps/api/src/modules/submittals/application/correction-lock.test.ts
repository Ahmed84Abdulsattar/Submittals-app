import type { Correction, LogType } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { FixedClock } from '../../../platform/clock';
import type { AppConfig } from '../../../platform/config';
import type { EventBus } from '../../../platform/events';
import { SyncRunningError } from '../domain/errors';
import type { StoredRow } from '../domain/row-model';
import { storedRow } from '../domain/rows.fixture';
import { CreateCorrectionUseCase } from './create-correction';
import { CorrectionDecisions } from './decide-correction';
import type {
  AuditTrail,
  CorrectionRecord,
  CorrectionRepository,
  LogLock,
  LogRowWriter,
  RowRepository,
  UnitOfWork,
} from './ports';
import type { ReadModelRefresher } from './read-model-refresher';
import type { CorrectionReconciler } from './reconcile-corrections';
import { ApplySync } from './sync-log';

/**
 * ADR-0012, risk R-DB1 (database testing C1/C2): a correction write takes the sync lock of its project + log BEFORE it reads what it writes (lock first,
 * then rows), reads the row again under the lock, and gives up with SYNC_IN_PROGRESS when the bounded wait runs out.
 */

const PROJECT = 'project-1';
const REASON = 'Consultant stamp read from the wrong transmittal.';
const TM = 'user-tm';

/** Records every port call in order; the lock is granted unless `busy`. */
function world(options: { busy?: boolean; rowReads?: readonly StoredRow[] } = {}) {
  const steps: string[] = [];
  const reads = [...(options.rowReads ?? [storedRow({ submittalRef: 'SD-011', consultantCode: 'C' }, { id: 'row-1' })])];
  const saved: CorrectionRecord[] = [];
  const recordOf = (c: Correction, row: StoredRow): CorrectionRecord => ({
    correction: c, projectId: PROJECT, submittalId: row.id,
    identity: { logType: row.data.logType, submittalRef: row.data.submittalRef, rev: row.data.rev },
    sheet: 'SD Log', rowNumber: 10, createdBy: { id: TM, name: 'TM' }, resolutionReason: null, resolvedBy: null, resolvedAt: null,
  });
  const lock: LogLock = {
    acquire: (projectId, logType) => Promise.resolve(void steps.push(`lock:${projectId}:${logType}`)),
    acquireWithin: (projectId, logType) => {
      steps.push(`lock-within:${projectId}:${logType}`);
      return Promise.resolve(options.busy !== true);
    },
  };
  const rows = {
    findById: () => {
      steps.push('row.read');
      const row = reads.length > 1 ? reads.shift() : reads[0];
      return Promise.resolve(row ?? null);
    },
    setOverrides: () => Promise.resolve(void steps.push('row.overrides')),
  } as unknown as RowRepository;
  const corrections = {
    inEffectForRow: () => Promise.resolve(saved.map((r) => r.correction)),
    find: (_p: string, id: string) => {
      steps.push('correction.read');
      return Promise.resolve(saved.find((r) => r.correction.id === id) ?? null);
    },
    insert: (n: { correction: Correction }) => {
      steps.push('correction.insert');
      saved.push(recordOf(n.correction, reads[0] ?? storedRow()));
      return Promise.resolve();
    },
    save: () => Promise.resolve(void steps.push('correction.save')),
  } as unknown as CorrectionRepository;
  const audit: AuditTrail = { append: () => Promise.resolve(void steps.push('audit')) };
  const refresher = { forRef: () => Promise.resolve(), forProject: () => Promise.resolve() } as unknown as ReadModelRefresher;
  const published: string[] = [];
  const bus = { publish: (e: { name: string }) => Promise.resolve(void published.push(e.name)) } as unknown as EventBus;
  const uow: UnitOfWork = { run: (work) => work() };
  const config = { allowLogEdits: true } as AppConfig;
  const clock = new FixedClock(new Date('2026-10-19T08:00:00Z'));
  return {
    steps, saved, published, lock, uow, clock, refresher, bus,
    create: new CreateCorrectionUseCase(config, clock, uow, rows, corrections, audit, refresher, bus, lock),
    decisions: new CorrectionDecisions(config, clock, uow, rows, corrections, audit, refresher, bus, lock),
  };
}

const createInput = { projectId: PROJECT, submittalId: 'row-1', userId: TM, body: { field: 'consultantCode', value: 'A', reason: REASON } };
const writes = (steps: readonly string[]) => steps.filter((s) => !s.endsWith('.read') && !s.startsWith('lock'));

describe('CreateCorrectionUseCase takes the sync lock of the row\'s log first (ADR-0012, risk R-DB1 (database testing C1/C2))', () => {
  it('locks the project + log of the row before any write, and reads the row again under the lock', async () => {
    const w = world();
    await w.create.execute(createInput);
    expect(w.steps.slice(0, 3)).toEqual(['row.read', `lock-within:${PROJECT}:SD`, 'row.read']);
    expect(w.steps.indexOf(`lock-within:${PROJECT}:SD`)).toBeLessThan(w.steps.indexOf('correction.insert'));
  });

  it('the correction is made against the Excel value as the sync left it (C1b), not the one read before the lock', async () => {
    const before = storedRow({ submittalRef: 'SD-011', consultantCode: 'C' }, { id: 'row-1' });
    const afterSync = storedRow({ submittalRef: 'SD-011', consultantCode: 'B' }, { id: 'row-1' });
    const w = world({ rowReads: [before, afterSync] });
    const created = await w.create.execute(createInput);
    expect(created.excelValue).toBe('B');
  });

  it('a MS row locks the MS log', async () => {
    const w = world({ rowReads: [storedRow({ logType: 'MS' as LogType, submittalRef: 'MS-001' }, { id: 'row-1' })] });
    await w.create.execute({ ...createInput, body: { field: 'remarks', value: 'fixed', reason: REASON } });
    expect(w.steps).toContain(`lock-within:${PROJECT}:MS`);
  });

  it('a sync that keeps the lock past the wait: SYNC_IN_PROGRESS, nothing written, nothing announced', async () => {
    const w = world({ busy: true });
    await expect(w.create.execute(createInput)).rejects.toBeInstanceOf(SyncRunningError);
    await expect(world({ busy: true }).create.execute(createInput)).rejects.toMatchObject({ code: 'SYNC_IN_PROGRESS' });
    expect(writes(w.steps)).toEqual([]);
    expect(w.published).toEqual([]);
  });
});

describe('CorrectionDecisions take the sync lock of the correction\'s log first (ADR-0012, risk R-DB1 (database testing C1/C2))', () => {
  async function withOpenCorrection(busy: boolean) {
    const w = world({ busy });
    const free = world();
    const created = await free.create.execute(createInput);
    w.saved.push(...free.saved);
    return { w, id: created.id };
  }

  it('withdraw: read, lock the log, read again, then write', async () => {
    const { w, id } = await withOpenCorrection(false);
    await w.decisions.withdraw({ projectId: PROJECT, correctionId: id, userId: TM }, { reason: REASON });
    expect(w.steps.slice(0, 4)).toEqual(['correction.read', `lock-within:${PROJECT}:SD`, 'correction.read', 'correction.save']);
  });

  it('resolve while a sync keeps the lock: SYNC_IN_PROGRESS, nothing written', async () => {
    const { w, id } = await withOpenCorrection(true);
    const deciding = w.decisions.resolve({ projectId: PROJECT, correctionId: id, userId: TM }, { decision: 'ACCEPT_EXCEL' });
    await expect(deciding).rejects.toBeInstanceOf(SyncRunningError);
    expect(writes(w.steps)).toEqual([]);
    expect(w.published).toEqual([]);
  });
});

describe('ApplySync takes the same lock as its first statement', () => {
  it('locks the project + log (unbounded, re-entrant in the sync) before it loads or writes any row', async () => {
    const w = world();
    const writer = {
      loadScope: () => {
        w.steps.push('rows.load');
        return Promise.resolve([]);
      },
      insert: () => Promise.resolve(),
      update: () => Promise.resolve(),
      touch: () => Promise.resolve(),
      softRemove: () => Promise.resolve(),
    } as unknown as LogRowWriter;
    const reconciler = { reconcile: () => Promise.resolve({ resolved: 0, inConflict: 0, raised: [] }) } as unknown as CorrectionReconciler;
    const apply = new ApplySync(w.clock, w.uow, writer, reconciler, w.refresher, w.bus, w.lock, { record: () => Promise.resolve(), listOf: () => Promise.resolve([]), listSince: () => Promise.resolve([]), listSinceOf: () => Promise.resolve(new Map()), newest: () => Promise.resolve(null) });
    await apply.execute({ projectId: PROJECT, logType: 'MS', source: 'UNIFIED', sourceFileId: 'file-1', syncRunId: 'run-1', records: [] });
    expect(w.steps.slice(0, 2)).toEqual([`lock:${PROJECT}:MS`, 'rows.load']);
  });
});
