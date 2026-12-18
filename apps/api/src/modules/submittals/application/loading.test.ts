import type { SubmittalListQuery } from '@innovo/contracts';
import type { LogType } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { FixedClock } from '../../../platform/clock';
import { ProjectNotFoundError } from '../domain/errors';
import { storedRow, testSettings } from '../domain/rows.fixture';
import { EvaluatedLogs } from './evaluated-logs';
import { LogCache } from './log-cache';
import type { CorrectionRepository, LogVersionReader, ProjectContext, ProjectSettingsReader, RowRepository } from './ports';
import { ListPortfolioSubmittals } from './portfolio-queries';
import { ListSubmittals } from './register-queries';
import { RowViewLoader } from './row-view-loader';

/** D52: the reads a register answer needs start together; what did not change since the last answer is not read again. */

const SCOPE = { retired: false, removed: false, logType: 'SD' } as const;
const contextOf = (id: string): ProjectContext => ({ id, code: id, name: id, settings: testSettings() });

/** Ports whose reads record that they started and resolve only while the gate is open. */
function gatedPorts(known: readonly string[]) {
  let release: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => (release = resolve));
  const started: string[] = [];
  const versions = new Map<string, string>();
  const clock = { now: new Date('2026-10-19T08:00:00Z') };
  const after = async <T>(name: string, value: () => T): Promise<T> => {
    started.push(name);
    await opened;
    return value();
  };
  const rowOf = (id: string) => ({ ...storedRow({ submittalRef: `${id}-1` }, { id: `${id}-row` }), projectId: id });
  const rows = {
    loadProjectsRows: (ids: readonly string[], scope: { logType?: LogType }) =>
      after(`rows:${scope.logType}:${ids.join(',')}`, () => (scope.logType === 'SD' ? ids.map(rowOf) : [])),
  } as unknown as RowRepository;
  const corrections = {
    allOfProjects: (ids: readonly string[]) => after(`corrections:${ids.join(',')}`, () => new Map()),
  } as unknown as CorrectionRepository;
  const settings: ProjectSettingsReader = {
    get: (id) => after(`project:${id}`, () => (known.includes(id) ? contextOf(id) : null)),
    getMany: (ids) => after(`projects:${ids.join(',')}`, () => ids.filter((id) => known.includes(id)).map(contextOf)),
  };
  const reader: LogVersionReader = {
    versionsOf: (ids) => after(`versions:${ids.join(',')}`, () => new Map([...versions].filter(([k]) => ids.includes(k.split(':')[0] ?? '')))),
  };
  const ticking = { now: () => clock.now, today: () => new FixedClock(clock.now).today() };
  const logs = new EvaluatedLogs(rows, corrections, reader, new LogCache(), ticking);
  const bump = (id: string, version: string) => versions.set(`${id}:SD`, version);
  return { started, open: () => release(), bump, clock, loader: new RowViewLoader(rows, corrections, settings, logs, ticking) };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const readsOf = (started: readonly string[]) => started.filter((s) => s.startsWith('rows:')).length;

describe('RowViewLoader.forProject', () => {
  it('reads the version and the settings side by side, before any row', async () => {
    const { started, open, loader } = gatedPorts(['p1']);
    const loading = loader.forProject('p1', SCOPE);
    await tick();
    expect([...started].sort()).toEqual(['project:p1', 'versions:p1']);
    open();
    expect((await loading).views).toHaveLength(1);
    expect(started.slice(2).sort()).toEqual(['corrections:p1', 'rows:SD:p1']);
  });

  it('answers ProjectNotFound for an unknown project, without reading rows', async () => {
    const { started, open, loader } = gatedPorts([]);
    const loading = loader.forProject('not-a-uuid', SCOPE);
    open();
    await expect(loading).rejects.toBeInstanceOf(ProjectNotFoundError);
    expect(readsOf(started)).toBe(0);
  });

  it('reads the rows again only when the version or the day changed (ADR-0020)', async () => {
    const { started, open, bump, clock, loader } = gatedPorts(['p1']);
    open();
    bump('p1', '1');
    const first = await loader.forProject('p1', SCOPE);
    const second = await loader.forProject('p1', SCOPE);
    expect(readsOf(started)).toBe(1);
    expect(second.views[0]).toBe(first.views[0]);
    bump('p1', '2');
    await loader.forProject('p1', SCOPE);
    expect(readsOf(started)).toBe(2);
    clock.now = new Date('2026-10-20T08:00:00Z');
    await loader.forProject('p1', SCOPE);
    expect(readsOf(started)).toBe(3);
  });

  it('a log whose version the caller may not see is read for them, never answered from the cache nor kept', async () => {
    const { started, open, loader } = gatedPorts(['p1']);
    open();
    await loader.forProject('p1', SCOPE);
    await loader.forProject('p1', SCOPE);
    expect(readsOf(started)).toBe(2);
  });

  it('`fresh` always reads the database, whatever the cache holds', async () => {
    const { started, open, bump, loader } = gatedPorts(['p1']);
    open();
    bump('p1', '1');
    await loader.forProject('p1', SCOPE);
    expect(await loader.fresh('p1', 'SD')).toHaveLength(1);
    expect(await loader.fresh('p1', 'SD')).toHaveLength(1);
    expect(readsOf(started)).toBe(3);
  });
});

describe('register answers', () => {
  it('a project register counts the revisions from the rows it loaded', async () => {
    const { open, loader } = gatedPorts(['p1']);
    open();
    const { items } = await new ListSubmittals(loader).execute('p1', { logType: 'SD' } as SubmittalListQuery);
    expect(items.map((s) => s.revisionCount)).toEqual([1]);
  });

  it('the portfolio register loads every project in ONE batched read each of settings, rows and corrections (P1)', async () => {
    const { started, open, loader } = gatedPorts(['p1', 'p2', 'p3']);
    const listing = new ListPortfolioSubmittals(loader).execute(['p1', 'p2', 'p3'], { logType: 'SD' });
    open();
    expect((await listing).items.map((s) => s.projectId).sort()).toEqual(['p1', 'p2', 'p3']);
    expect([...started].sort()).toEqual(['corrections:p1,p2,p3', 'projects:p1,p2,p3', 'rows:SD:p1,p2,p3', 'versions:p1,p2,p3']);
  });

  it('an unknown project among the portfolio ids answers ProjectNotFound, as the per-project load does', async () => {
    const { open, loader } = gatedPorts(['p1']);
    const listing = new ListPortfolioSubmittals(loader).execute(['p1', 'p9'], { logType: 'SD' });
    open();
    await expect(listing).rejects.toBeInstanceOf(ProjectNotFoundError);
  });
});
