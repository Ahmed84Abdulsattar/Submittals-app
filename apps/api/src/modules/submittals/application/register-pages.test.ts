import { refKeyOf, type Correction, type LogType } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { FixedClock } from '../../../platform/clock';
import { ExportAudit } from './export-audit';
import { RecordingAuditTrail } from '../../../platform/persistence/testing';
import { ProjectNotFoundError } from '../domain/errors';
import type { FilterOptionValues } from '../domain/filter-options';
import type { RegisterQuery } from '../domain/register-query';
import type { StoredRow } from '../domain/row-model';
import { storedRow, testSettings } from '../domain/rows.fixture';
import type { CorrectionRepository, ProjectContext, ProjectSettingsReader, RowRepository } from './ports';
import { GetFilterOptions, ListPortfolioSubmittals } from './portfolio-queries';
import type { RegisterFreshness } from './register-freshness';
import type { RegisterIndexReader, RegisterIndexStore, RegisterScope } from './register-index.port';
import { RegisterPages } from './register-pages';
import { ExportRegister } from './export-register';
import type { LogFileReader } from './log-file.port';
import { ListSubmittals } from './register-queries';

/** ADR-0029 section 4: the page's ids come from the index; the rows are presented with their whole Ref. */

const NO_FILE: LogFileReader = { lastSavedAt: () => Promise.resolve(null) };
const contextOf = (id: string): ProjectContext => ({ id, code: id.toUpperCase(), name: id, settings: testSettings() });
const row = (projectId: string, id: string, data: Parameters<typeof storedRow>[0]): StoredRow => ({
  ...storedRow(data, { id }),
  projectId,
});

const ROWS: readonly StoredRow[] = [
  row('p1', 'r1', { submittalRef: 'A-1', rev: 0, dateSubmitted: '2026-09-01', dateReturned: '2026-09-10', consultantCode: 'C' }),
  row('p1', 'r2', { submittalRef: 'a-1 ', rev: 1, dateSubmitted: '2026-10-01' }),
  row('p1', 'r3', { submittalRef: 'B-1', plannedSubmissionDate: '2026-12-01' }),
  row('p2', 'r4', { submittalRef: 'A-1', dateSubmitted: '2026-10-02' }),
];

function world(known: readonly string[] = ['p1', 'p2']) {
  const calls: string[] = [];
  const pages: { ids: readonly string[]; total: number } = { ids: ['r2', 'r4', 'gone'], total: 7 };
  const index: RegisterIndexReader = {
    page: (scope: RegisterScope, query: RegisterQuery, window) => {
      calls.push(`page ${scope.projectIds.join(',')} ${scope.logType} ${query.revisionStates.join('')} ${window.skip}/${window.take}`);
      return Promise.resolve({ total: pages.total, ids: pages.ids });
    },
    allIds: (scope: RegisterScope) => Promise.resolve(void calls.push(`allIds ${scope.projectIds.join(',')} ${scope.logType}`)).then(() => [...pages.ids]),
    refRowIds: (ids) => {
      const refs = new Set(ROWS.filter((r) => ids.includes(r.id)).map((r) => `${r.projectId}|${refKeyOf(r.data.submittalRef)}`));
      return Promise.resolve(ROWS.filter((r) => refs.has(`${r.projectId}|${refKeyOf(r.data.submittalRef)}`)).map((r) => r.id));
    },
  };
  const rows = { loadByIds: (ids: readonly string[]) => Promise.resolve(ROWS.filter((r) => ids.includes(r.id))) } as unknown as RowRepository;
  const corrections = { inEffectForRows: () => Promise.resolve(new Map<string, Correction[]>()) } as unknown as CorrectionRepository;
  const projects: ProjectSettingsReader = {
    get: (id) => Promise.resolve(known.includes(id) ? contextOf(id) : null),
    getMany: (ids) => Promise.resolve(ids.filter((id) => known.includes(id)).map(contextOf)),
  };
  const freshness = {
    ensure: (list: readonly ProjectContext[], logType: LogType) => Promise.resolve(void calls.push(`ensure ${list.map((p) => p.id).join(',')} ${logType}`)),
  } as unknown as RegisterFreshness;
  const registerPages = new RegisterPages(index, rows, corrections, projects, freshness, new FixedClock(new Date('2026-10-19T08:00:00Z')));
  return { calls, pages, index, registerPages };
}

describe('ListPortfolioSubmittals over the register index', () => {
  it('ensures the asked logs are fresh, reads one page of ids and presents those rows in that order', async () => {
    const { calls, index, registerPages } = world();
    const page = await new ListPortfolioSubmittals(registerPages, index).execute(['p1', 'p2'], { logType: 'SD', page: 2, pageSize: 3 });
    expect(calls).toEqual(['ensure p1,p2 SD', 'page p1,p2 SD L 3/3']);
    expect(page).toMatchObject({ page: 2, pageSize: 3, total: 7, totalPages: 3 });
    expect(page.items.map((s) => [s.projectId, s.id, s.revisionState, s.revisionCount])).toEqual([
      ['p1', 'r2', 'L', 2],
      ['p2', 'r4', 'L', 1],
    ]);
  });

  it('narrows to the asked projects the caller may see', async () => {
    const { calls, index, registerPages } = world();
    await new ListPortfolioSubmittals(registerPages, index).execute(['p1', 'p2'], { logType: 'SD', projectIds: ['p2', 'p9'] });
    expect(calls).toEqual(['ensure p2 SD', 'page p2 SD L 0/50']);
  });

  it('an unknown project among the portfolio ids answers ProjectNotFound, as the per-project load does', async () => {
    const { index, registerPages } = world(['p1']);
    await expect(new ListPortfolioSubmittals(registerPages, index).execute(['p1', 'p9'], { logType: 'SD' })).rejects.toBeInstanceOf(
      ProjectNotFoundError,
    );
  });
});

describe('RegisterPages.present', () => {
  it('evaluates a page row with every revision of its Ref. (superseded rows keep their state)', async () => {
    const { registerPages } = world();
    const projects = await registerPages.ready(['p1'], 'SD');
    const rows = await registerPages.present(['r1', 'r3'], projects);
    expect(rows.map((r) => [r.submittal.id, r.submittal.revisionState, r.submittal.status])).toEqual([
      ['r1', 'S', 'C'],
      ['r3', 'L', 'NS'],
    ]);
  });
});

describe('GetFilterOptions.acrossProjects', () => {
  it('merges the option values each log keeps, in the order of the projects', async () => {
    const { registerPages } = world();
    const values = (subcontractors: string[]): FilterOptionValues => ({
      subcontractors, location1: [], location2: [], location3: [], categories: [], groups: [], disciplines: [],
    });
    const store = {
      filterValuesOf: () => Promise.resolve(new Map([['p2', values(['beta', 'Alpha'])], ['p1', values(['BETA', '(none)'])]])),
    } as unknown as RegisterIndexStore;
    const options = await new GetFilterOptions(registerPages, store).acrossProjects(['p1', 'p2'], 'SD');
    expect(options.subcontractors).toEqual(['Alpha', 'BETA']);
  });
});

describe('the project register on the same path (ADR-0029 B6)', () => {
  it('ListSubmittals ensures the log is fresh, pages its ids in SQL and presents them', async () => {
    const { calls, pages, index, registerPages } = world();
    pages.ids = ['r3', 'r2', 'gone'];
    const page = await new ListSubmittals(registerPages, index).execute('p1', { logType: 'SD', page: 1, pageSize: 50 });
    expect(calls).toEqual(['ensure p1 SD', 'page p1 SD L 0/50']);
    expect(page).toMatchObject({ total: 7 });
    expect(page.items.map((s) => [s.id, s.revisionCount])).toEqual([['r3', 1], ['r2', 2]]);
    await expect(new ListSubmittals(registerPages, index).execute('p9', { logType: 'SD', page: 1, pageSize: 50 })).rejects.toBeInstanceOf(
      ProjectNotFoundError,
    );
  });

  it('GetFilterOptions.execute reads the option values the log keeps', async () => {
    const { calls, registerPages } = world();
    const store = { filterValuesOf: (ids: readonly string[]) => Promise.resolve(new Map(ids.map((id) => [id, OPTIONS] as const))) };
    const options = await new GetFilterOptions(registerPages, store as unknown as RegisterIndexStore).execute('p1', 'MS');
    expect(calls).toEqual(['ensure p1 MS']);
    expect(options.subcontractors).toEqual(['Alpha']);
  });

  it('ExportRegister writes the matching rows in order, and the empty sheet when none match', async () => {
    const { calls, pages, index, registerPages } = world();
    pages.ids = ['r3', 'r1'];
    const exporter = new ExportRegister(registerPages, index, NO_FILE, new FixedClock(new Date('2026-12-18T08:00:00Z')), {
      businessTimeZone: 'Asia/Dubai',
    }, new ExportAudit(new RecordingAuditTrail()));
    const sheets = await exporter.sheets('p1', { logType: 'SD' });
    expect(calls).toEqual(['ensure p1 SD', 'allIds p1 SD']);
    expect(sheets.map((s) => [s.name, s.rows.map((r) => r[0])])).toEqual([['SD Log', ['B-1', 'A-1']]]);
    pages.ids = [];
    expect((await exporter.sheets('p1', { logType: 'SD' })).map((s) => [s.name, s.rows.length])).toEqual([
      ['Register', 0],
    ]);
  });

  it('ExportRegister audits every produced file with the project, log, period and file name', async () => {
    const { pages, index, registerPages } = world();
    pages.ids = ['r3', 'r1'];
    const trail = new RecordingAuditTrail();
    const clock = new FixedClock(new Date('2026-12-18T08:00:00Z'));
    const exporter = new ExportRegister(registerPages, index, NO_FILE, clock, { businessTimeZone: 'Asia/Dubai' }, new ExportAudit(trail));
    const file = await exporter.execute('p1', { logType: 'SD', fromMonth: '2026-09', toMonth: '2026-11' });
    expect(file.fileName).toBe('P1-SD-2026-09_to_2026-11.xlsx');
    expect(trail.entries).toEqual([
      {
        action: 'export.created',
        entityType: 'project',
        entityId: 'p1',
        projectId: 'p1',
        actorId: null,
        after: { kind: 'register', format: 'xlsx', logType: 'SD', period: '2026-09_to_2026-11', fileName: file.fileName },
      },
    ]);
  });
});

const OPTIONS: FilterOptionValues = {
  subcontractors: ['Alpha'], location1: [], location2: [], location3: [], categories: [], groups: [], disciplines: [],
};
