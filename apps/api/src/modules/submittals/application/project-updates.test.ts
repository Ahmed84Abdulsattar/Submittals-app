import { DataChecksSchema, PortfolioUpdatesSchema, ProjectUpdatesSchema, type UpdatesQuery } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { FixedClock } from '../../../platform/clock';
import type { StoredRow } from '../domain/row-model';
import { viewRows } from '../domain/row-views';
import { storedRow, testSettings } from '../domain/rows.fixture';
import { GetDataChecks, GetPortfolioUpdates, GetProjectUpdates } from './project-updates';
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
  listSinceOf: (ids, _l, since) => Promise.resolve(new Map(ids.map((id) => [id, changes.filter((c) => c.changedAt >= since)]))),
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
      groups: [{ id: 'APPROVED', count: 1, found: 1, items: [{ id: 'a', submittalRef: 'SD-1', rev: 0, title: 'Doors', subcontractor: null, before: null, after: 'B' }] }],
    });
  });

  it('reaches every counted row, 25 at a time, and searches one group without changing the counts', async () => {
    const old = '2026-01-01T08:00:00.000Z';
    const ref = (n: number) => `INN-I128-SUB-STR-B2-PODIUM-LEVEL-03-DRAWING-${String(n).padStart(4, '0')}`;
    const rows = Array.from({ length: 240 }, (_, i) => ({ ...storedRow({ submittalRef: ref(i + 1) }, { id: `r${i + 1}` }), createdAt: old }));
    const moved = rows.map((r): StoredChange => ({ ...change, id: `c-${r.id}`, submittalId: r.id, field: 'plannedSubmissionDate', oldValue: '2026-11-01', newValue: '2026-12-01' }));
    const page = async (query: Partial<UpdatesQuery>) =>
      (await new GetProjectUpdates(loaderOf(rows), storeOf(moved), clock).execute('p1', { logType: 'SD', period: 'LATEST', ...query })).groups[0];
    const pages = await Promise.all(Array.from({ length: 10 }, (_, i) => page({ group: 'PLAN_MOVED', page: i + 1 })));
    expect(pages.map((g) => g?.items.length)).toEqual([25, 25, 25, 25, 25, 25, 25, 25, 25, 15]);
    expect(new Set(pages.flatMap((g) => g?.items.map((i) => i.id))).size).toBe(240);
    expect(pages.every((g) => g?.count === 240 && g.found === 240)).toBe(true);
    expect(await page({ group: 'PLAN_MOVED', q: 'drawing-0240' })).toMatchObject({ count: 240, found: 1, items: [{ submittalRef: ref(240) }] });
  });

  it('an empty log has no file and no groups', async () => {
    const updates = await new GetProjectUpdates(loaderOf([]), storeOf([]), clock).execute('p1', { logType: 'SD', period: 'LATEST' });
    expect(updates).toEqual({ logType: 'SD', period: 'LATEST', lastFile: null, groups: [] });
  });
});

describe('GetPortfolioUpdates', () => {
  it('counts per project what its own page lists, by code, without the projects that do not have the log', async () => {
    const answered = storedRow({ submittalRef: 'SD-1', dateSubmitted: '2026-10-01', dateReturned: '2026-10-14', consultantCode: 'B' }, { id: 'a' });
    const rows = [{ ...answered, createdAt: '2026-01-01T08:00:00.000Z' }];
    const views = (list: StoredRow[]) => viewRows(list, [], testSettings(), clock.today());
    const project = (id: string, code: string) => ({ id, code, name: `Project ${code}`, settings: testSettings() });
    const loader = {
      eachProject: <T>(_ids: unknown, _scope: unknown, visit: (loaded: { project: unknown; views: unknown }) => T) =>
        Promise.resolve([{ project: project('p2', 'i130'), views: views([]) }, { project: project('p1', 'i128'), views: views(rows) }].map(visit)),
    } as unknown as RowViewLoader;
    const answer = PortfolioUpdatesSchema.parse(await new GetPortfolioUpdates(loader, storeOf([change]), clock).execute(['p1', 'p2'], { logType: 'SD', period: 'WEEK' }));
    expect(answer.projects).toEqual([
      {
        projectId: 'p1',
        code: 'i128',
        name: 'Project i128',
        listed: 1,
        groups: { APPROVED: 1, REJECTED: 0, SUBMITTED: 0, NEWLY_OVERDUE: 0, NEW: 0, PLAN_MOVED: 0, OTHER: 0, REMOVED: 0 },
      },
    ]);
    expect(answer.total.listed).toBe(1);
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
    const none = await new GetDataChecks(loaderOf(rows)).execute('p1', { logType: 'SD', group: 'CODE_WITHOUT_RETURN_DATE', q: 'no such row' });
    expect(none.groups).toEqual([{ id: 'CODE_WITHOUT_RETURN_DATE', count: 1, found: 0, items: [] }]);
    expect(checks.lookAlikes).toEqual([{ name: 'Al Nsar Metals', rows: 1, like: 'Al Nasr Metals', likeRows: 2 }]);
  });
});
