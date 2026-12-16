import { DataChecksSchema, ProjectUpdatesSchema } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { FixedClock } from '../../../platform/clock';
import type { StoredRow } from '../domain/row-model';
import { viewRows } from '../domain/row-views';
import { storedRow, testSettings } from '../domain/rows.fixture';
import { GetDataChecks, GetProjectUpdates } from './project-updates';
import type { RowViewLoader } from './row-view-loader';
import type { StoredChange, SubmittalChangeStore } from './submittal-history';

const clock = new FixedClock(new Date('2026-10-19T08:00:00Z'));
const loaderOf = (rows: StoredRow[]) =>
  ({
    forProject: () => Promise.resolve({ project: { id: 'p1', code: 'P1', name: 'One', settings: testSettings() }, views: viewRows(rows, [], testSettings(), clock.today()) }),
  }) as unknown as RowViewLoader;
const change: StoredChange = {
  id: 'c1', submittalId: 'a', field: 'consultantCode', oldValue: null, newValue: 'B', changedAt: '2026-10-15T08:00:00.000Z', fileName: 'new.xlsx',
};
const storeOf = (changes: StoredChange[]): SubmittalChangeStore => ({
  record: () => Promise.resolve(),
  listOf: () => Promise.resolve([]),
  listSince: (_p, _l, since) => Promise.resolve(changes.filter((c) => c.changedAt >= since)),
  newest: () => {
    const last = changes.at(-1);
    return Promise.resolve(last === undefined ? null : { name: last.fileName, readAt: last.changedAt });
  },
});

describe('GetProjectUpdates', () => {
  it('reads the latest file: its name, when, and the answers it brought', async () => {
    const rows = [storedRow({ submittalRef: 'SD-1', title: 'Doors', dateSubmitted: '2026-10-01', dateReturned: '2026-10-14', consultantCode: 'B' }, { id: 'a' })];
    const updates = await new GetProjectUpdates(loaderOf(rows), storeOf([change]), clock).execute('p1', { logType: 'SD', period: 'LATEST' });
    expect(ProjectUpdatesSchema.parse(updates)).toEqual({
      logType: 'SD',
      period: 'LATEST',
      lastFile: { name: 'new.xlsx', readAt: change.changedAt },
      groups: [{ id: 'APPROVED', count: 1, items: [{ id: 'a', submittalRef: 'SD-1', rev: 0, title: 'Doors', subcontractor: null, before: null, after: 'B' }] }],
    });
  });

  it('an empty log has no file and no groups', async () => {
    const updates = await new GetProjectUpdates(loaderOf([]), storeOf([]), clock).execute('p1', { logType: 'SD', period: 'LATEST' });
    expect(updates).toEqual({ logType: 'SD', period: 'LATEST', lastFile: null, groups: [] });
  });
});

describe('GetDataChecks', () => {
  it('checks one log with the Excel values and compares the names of every log', async () => {
    const rows = [
      storedRow({ submittalRef: 'SD-1', consultantCode: 'B', dateSubmitted: '2026-10-01', sourceRow: 9, subcontractor: 'Al Nasr Metals' }),
      storedRow({ submittalRef: 'SD-2', plannedSubmissionDate: '2026-11-01', subcontractor: 'Al Nasr Metals' }),
      storedRow({ logType: 'MS', submittalRef: 'MS-1', consultantCode: 'B', subcontractor: 'Al Nsar Metals' }),
    ];
    const checks = DataChecksSchema.parse(await new GetDataChecks(loaderOf(rows)).execute('p1', { logType: 'SD' }));
    expect(checks.rows).toBe(1);
    expect(checks.groups.map((g) => [g.id, g.count, g.items[0]?.excelRow])).toEqual([['CODE_WITHOUT_RETURN_DATE', 1, 9]]);
    expect(checks.lookAlikes).toEqual([{ name: 'Al Nsar Metals', rows: 1, like: 'Al Nasr Metals', likeRows: 2 }]);
  });
});
