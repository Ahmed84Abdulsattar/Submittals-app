import { KPI_DIGEST_REVISION, applyCorrections, digestOf, type Correction } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { REGISTER_INDEX_REVISION } from '../domain/register-index';
import { viewRows } from '../domain/row-views';
import { storedRow, testSettings, TODAY } from '../domain/rows.fixture';
import type { UnitOfWork } from '../../../platform/persistence';
import type { LogLock } from './ports';
import type { HashedIndexRow, RegisterIndexStore, RegisterLogWrite } from './register-index.port';
import { RegisterIndexer, kpiDigestOfLog } from './register-indexer';
import type { FreshLog, RowViewLoader } from './row-view-loader';
import { settingsHashOf } from './settings-hash';

const SETTINGS = testSettings();
const project = { id: 'p1', code: 'P1', name: 'P1', settings: SETTINGS };

function logOf(): FreshLog {
  const rows = [
    storedRow({ submittalRef: 'A-1', subcontractor: 'Alpha' }, { id: 'a' }),
    storedRow({ submittalRef: 'A-2', subcontractor: 'Beta' }, { id: 'b' }),
    storedRow({ logType: 'MS', submittalRef: 'M-1' }, { id: 'm' }),
  ];
  return { project, today: TODAY, views: viewRows(rows, [], SETTINGS, TODAY) };
}

function world(stored: ReadonlyMap<string, string>) {
  const steps: string[] = [];
  const written: { rows: HashedIndexRow[]; log: RegisterLogWrite | null; deleted: string[] } = { rows: [], log: null, deleted: [] };
  const store = {
    hashesOf: () => Promise.resolve(stored),
    upsertRows: (rows: readonly HashedIndexRow[]) => Promise.resolve(void (steps.push('upsert'), written.rows.push(...rows))),
    deleteRows: (ids: readonly string[]) => Promise.resolve(void (steps.push('delete'), written.deleted.push(...ids))),
    saveLog: (log: RegisterLogWrite) => Promise.resolve(void (steps.push('log'), (written.log = log))),
  } as unknown as RegisterIndexStore;
  const loader = { freshLog: () => Promise.resolve(void steps.push('load')).then(logOf) } as unknown as RowViewLoader;
  const uow: UnitOfWork = { run: async (work) => (steps.push('begin'), await work()) };
  const lock = { acquire: () => Promise.resolve(void steps.push('lock')) } as unknown as LogLock;
  return { steps, written, indexer: new RegisterIndexer(loader, store, uow, lock) };
}

describe('RegisterIndexer (ADR-0029 section 2)', () => {
  it('writes every row of the log type, then the stamp and the option values, last', async () => {
    const { steps, written, indexer } = world(new Map());
    await indexer.write('p1', 'SD', logOf());
    expect(steps).toEqual(['upsert', 'log']);
    expect(written.rows.map((r) => r.row.id)).toEqual(['a', 'b']);
    expect(written.log).toEqual({
      projectId: 'p1',
      logType: 'SD',
      settingsHash: settingsHashOf(SETTINGS),
      businessDay: TODAY,
      rulesRevision: REGISTER_INDEX_REVISION,
      filterValues: expect.objectContaining({ subcontractors: ['Alpha', 'Beta'] }),
      rowCount: 2,
      kpiDigest: kpiDigestOfLog('SD', logOf().views.slice(0, 2)),
      digestRevision: KPI_DIGEST_REVISION,
    });
  });

  it('writes only the rows whose values changed and removes the ids that are gone', async () => {
    const first = world(new Map());
    await first.indexer.write('p1', 'SD', logOf());
    const hashes = new Map(first.written.rows.map((r) => [r.row.id, r.contentHash] as const));
    const again = world(new Map([...hashes, ['a', 'old'], ['purged', 'x']]));
    await again.indexer.write('p1', 'SD', logOf());
    expect(again.steps).toEqual(['delete', 'upsert', 'log']);
    expect(again.written.deleted).toEqual(['purged']);
    expect(again.written.rows.map((r) => r.row.id)).toEqual(['a']);
    const same = world(hashes);
    await same.indexer.write('p1', 'SD', logOf());
    expect(same.steps).toEqual(['log']);
  });

  it('digests the live rows with corrections applied, in row order, as reporting reads them (ADR-0030)', () => {
    const correction: Correction = {
      id: 'c1',
      rowKey: 'SD|UNIFIED|K-2|0',
      field: 'consultantCode',
      excelValue: null,
      correctedValue: 'A',
      reason: 'Consultant letter not typed in the log',
      correctedBy: 'tm',
      correctedAt: '2026-10-01T08:00:00Z',
      status: 'ACTIVE',
      conflictExcelValue: null,
      resolution: null,
    };
    const rows = [
      storedRow({ submittalRef: 'K-1', subcontractor: 'Gamma', dateSubmitted: '2026-09-01' }, { id: 'k1' }),
      storedRow({ submittalRef: 'K-2', subcontractor: 'gamma', dateSubmitted: '2026-09-02' }, { id: 'k2' }),
      storedRow({ submittalRef: 'K-3', consultantCode: 'C' }, { id: 'k3', removedAt: '2026-10-02T08:00:00.000Z' }),
      storedRow({ submittalRef: 'K-4', retired: true }, { id: 'k4', retiredAt: '2026-10-02T08:00:00.000Z' }),
      // Later revisions of the live Refs: evaluated with the live rows, they would make K-1 and K-2 superseded.
      storedRow({ submittalRef: 'K-1', rev: 1, consultantCode: 'D' }, { id: 'k1r1', removedAt: '2026-10-03T08:00:00.000Z' }),
      storedRow({ submittalRef: 'K-2', rev: 1, retired: true }, { id: 'k2r1', retiredAt: '2026-10-03T08:00:00.000Z' }),
    ];
    const log: FreshLog = { project, today: TODAY, views: viewRows(rows, [correction], SETTINGS, TODAY) };
    const reporting = rows
      .filter((r) => r.removedAt === null)
      .map((r) => ({ ...r.data, rowKey: r.rowKey }))
      .filter((r) => !r.retired)
      .map((r) => applyCorrections(r, r.rowKey, [correction]).row);
    const expected = digestOf({ rows: reporting, settings: SETTINGS }, { today: TODAY, filter: { logTypes: ['SD'] } });
    const digest = kpiDigestOfLog('SD', log.views);
    expect(digest).toEqual(expected);
    expect(digest.tally.total).toBe(2);
    expect(digest.tally.statuses.A).toBe(1);
    expect(digest.states).toEqual(expect.objectContaining({ L: 2, S: 0 }));
  });

  it('on its own takes a transaction and the log lock before it reads the rows', async () => {
    const { steps, indexer } = world(new Map());
    await indexer.rebuild('p1', 'MS');
    expect(steps).toEqual(['begin', 'lock', 'load', 'upsert', 'log']);
  });
});
