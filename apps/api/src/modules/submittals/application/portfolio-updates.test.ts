import type { LogType, PortfolioUpdates, PortfolioUpdatesQuery } from '@innovo/contracts';
import { countUpdates, periodStart, sumUpdates, updatesSince } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { FixedClock } from '../../../platform/clock';
import { isInScope } from '../domain/evaluated-log';
import type { StoredRow } from '../domain/row-model';
import { storedRow, testSettings } from '../domain/rows.fixture';
import { EvaluatedLogs } from './evaluated-logs';
import { LogCache } from './log-cache';
import type { CorrectionRepository, LogVersionReader, ProjectContext, ProjectSettingsReader, RowRepository } from './ports';
import { GetPortfolioUpdates } from './project-updates';
import { RowViewLoader } from './row-view-loader';
import type { StoredChange, SubmittalChangeStore } from './submittal-history';

/** GET /portfolio/updates counts one project's rows at a time, with the same answer as when every project was loaded at once. */

const clock = new FixedClock(new Date('2026-10-19T08:00:00Z'));
const OLD = '2026-01-01T08:00:00.000Z';
const contextOf = (id: string): ProjectContext => ({ id, code: `i1${id.slice(1)}`, name: id, settings: testSettings() });
const rowOf = (projectId: string, n: number, values: Parameters<typeof storedRow>[0]): StoredRow => ({
  ...storedRow({ submittalRef: `${projectId}-SD-${n}`, ...values }, { id: `${projectId}-${n}` }),
  projectId,
  createdAt: n === 3 ? '2026-10-16T08:00:00.000Z' : OLD,
});

const ROWS: StoredRow[] = [
  rowOf('p1', 1, { dateSubmitted: '2026-10-01', dateReturned: '2026-10-14', consultantCode: 'B' }),
  rowOf('p1', 2, { dateSubmitted: '2026-09-01', dateReturned: '2026-10-15', consultantCode: 'C' }),
  rowOf('p1', 3, { plannedSubmissionDate: '2026-11-01' }),
  rowOf('p3', 1, { dateSubmitted: '2026-10-10' }),
  rowOf('p3', 3, { dateSubmitted: '2026-10-12', dateReturned: '2026-10-16', consultantCode: 'A' }),
];
const CHANGES: StoredChange[] = [
  { id: 'c1', submittalId: 'p1-1', field: 'consultantCode', oldValue: null, newValue: 'B', changedAt: '2026-10-15T08:00:00.000Z', fileName: 'a.xlsx' },
  { id: 'c2', submittalId: 'p1-2', field: 'consultantCode', oldValue: null, newValue: 'C', changedAt: '2026-10-15T09:00:00.000Z', fileName: 'a.xlsx' },
  { id: 'c3', submittalId: 'p3-1', field: 'dateSubmitted', oldValue: null, newValue: '2026-10-10', changedAt: '2026-10-17T08:00:00.000Z', fileName: 'b.xlsx' },
];

function world() {
  const rowReads: string[][] = [];
  const rows = {
    loadProjectsRows: (ids: readonly string[], scope: { logType?: LogType }) => {
      rowReads.push([...ids]);
      return Promise.resolve(ROWS.filter((r) => ids.includes(r.projectId) && r.data.logType === scope.logType));
    },
  } as unknown as RowRepository;
  const corrections = { allOfProjects: (ids: readonly string[]) => Promise.resolve(new Map(ids.map((id) => [id, []]))) } as unknown as CorrectionRepository;
  const settings: ProjectSettingsReader = {
    get: (id) => Promise.resolve(contextOf(id)),
    getMany: (ids) => Promise.resolve(ids.map(contextOf)),
  };
  const versions: LogVersionReader = { versionsOf: () => Promise.resolve(new Map()) };
  const logs = new EvaluatedLogs(rows, corrections, versions, new LogCache(), clock);
  const store = {
    listSinceOf: (ids: readonly string[], _l: LogType, since: string) =>
      Promise.resolve(new Map(ids.map((id) => [id, CHANGES.filter((c) => c.submittalId.startsWith(id) && c.changedAt >= since)]))),
  } as unknown as SubmittalChangeStore;
  return { rowReads, store, logs, loader: new RowViewLoader(rows, corrections, settings, logs, clock) };
}

/** Every project's logs evaluated in ONE call, as the portfolio answer was computed before it went one project at a time. */
async function loadedAtOnce(logs: EvaluatedLogs, ids: readonly string[], logType: LogType) {
  const projects = ids.map(contextOf);
  const logsOf = await logs.of(projects, await logs.versionsOf(ids), logType);
  const scope = { retired: false, removed: true, logType };
  return projects.map((project) => ({
    project,
    views: (logsOf.get(project.id) ?? []).flatMap((log) => log.views.filter((v) => isInScope(v.stored, scope))),
  }));
}

/** The answer as computed before: every project's rows loaded together, then counted. */
async function allAtOnce(logs: EvaluatedLogs, store: SubmittalChangeStore, visible: string[], query: PortfolioUpdatesQuery): Promise<PortfolioUpdates> {
  const since = periodStart(query.period, null, clock.now().toISOString()) ?? '';
  const [loaded, changes] = await Promise.all([loadedAtOnce(logs, visible, query.logType), store.listSinceOf(visible, query.logType, since)]);
  const projects = loaded
    .filter(({ views }) => views.length > 0)
    .map(({ project, views }) => {
      const logged = views.map(({ stored, ev }) => ({ id: stored.id, createdAt: stored.createdAt, removedAt: stored.removedAt, fileName: stored.sourceFile.name, ev }));
      const groups = updatesSince({ rows: logged, changes: changes.get(project.id) ?? [], since, settings: project.settings });
      return { projectId: project.id, code: project.code, name: project.name, ...countUpdates(groups) };
    })
    .sort((a, b) => a.code.localeCompare(b.code));
  return { logType: query.logType, period: query.period, total: sumUpdates(projects), projects };
}

describe('GetPortfolioUpdates', () => {
  const visible = ['p3', 'p2', 'p1'];

  it.each(['WEEK', 'MONTH'] as const)('answers as when every project was loaded at once (%s)', async (period) => {
    const query = { logType: 'SD' as const, period };
    const reference = world();
    const expected = await allAtOnce(reference.logs, reference.store, visible, query);
    expect(reference.rowReads).toEqual([visible]);
    const { loader, store } = world();
    expect(await new GetPortfolioUpdates(loader, store, clock).execute(visible, query)).toEqual(expected);
    expect(expected.projects.map((p) => p.projectId)).toEqual(['p1', 'p3']);
  });

  it('reads the rows of one project at a time', async () => {
    const { loader, store, rowReads } = world();
    await new GetPortfolioUpdates(loader, store, clock).execute(visible, { logType: 'SD', period: 'WEEK' });
    expect(rowReads).toEqual([['p3'], ['p2'], ['p1']]);
  });
});
