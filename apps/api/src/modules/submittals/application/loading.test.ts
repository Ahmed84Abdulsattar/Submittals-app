import type { SubmittalListQuery } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { FixedClock } from '../../../platform/clock';
import { ProjectNotFoundError } from '../domain/errors';
import type { RevisionKey } from '../domain/revision-count';
import { storedRow, testSettings } from '../domain/rows.fixture';
import type { CorrectionRepository, ProjectContext, ProjectSettingsReader, RowRepository } from './ports';
import { ListPortfolioSubmittals } from './portfolio-queries';
import { ListSubmittals } from './register-queries';
import { RowViewLoader } from './row-view-loader';

/** D52: the reads a register answer needs start together; nothing waits for another read it does not depend on. */

const clock = new FixedClock(new Date('2026-10-19T08:00:00Z'));
const contextOf = (id: string): ProjectContext => ({ id, code: id, name: id, settings: testSettings() });

interface Gate {
  readonly started: string[];
  open(): void;
}

/** Ports whose reads record that they started and resolve only once the gate opens. */
function gatedPorts(known: readonly string[], failRows = false) {
  let release: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => (release = resolve));
  const gate: Gate = { started: [], open: () => release() };
  const after = async <T>(name: string, value: () => T): Promise<T> => {
    gate.started.push(name);
    await opened;
    return value();
  };
  const rowOf = (id: string) => ({ ...storedRow({ submittalRef: `${id}-1` }, { id: `${id}-row` }), projectId: id });
  const rows = {
    loadProjectRows: (id: string) =>
      after(`rows:${id}`, () => {
        if (failRows) throw new TypeError('invalid input syntax for type uuid');
        return [rowOf(id)];
      }),
    loadProjectsRows: (ids: readonly string[]) => after(`rows:${ids.join(',')}`, () => ids.map(rowOf)),
    loadRevisionKeys: (id: string) => after(`keys:${id}`, (): RevisionKey[] => []),
    loadRevisionKeysOf: (ids: readonly string[]) =>
      after(`keys:${ids.join(',')}`, () => new Map(ids.map((id) => [id, [] as RevisionKey[]] as const))),
  } as unknown as RowRepository;
  const corrections = {
    inEffect: (id: string) => after(`corrections:${id}`, () => []),
    inEffectOf: (ids: readonly string[]) => after(`corrections:${ids.join(',')}`, () => []),
  } as unknown as CorrectionRepository;
  const settings: ProjectSettingsReader = {
    get: (id) => after(`project:${id}`, () => (known.includes(id) ? contextOf(id) : null)),
    getMany: (ids) => after(`projects:${ids.join(',')}`, () => ids.filter((id) => known.includes(id)).map(contextOf)),
  };
  return { gate, loader: new RowViewLoader(rows, corrections, settings, clock) };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('RowViewLoader.forProject', () => {
  it('reads settings, rows and corrections side by side', async () => {
    const { gate, loader } = gatedPorts(['p1']);
    const loading = loader.forProject('p1', { retired: false, removed: false });
    await tick();
    expect([...gate.started].sort()).toEqual(['corrections:p1', 'project:p1', 'rows:p1']);
    gate.open();
    expect((await loading).views).toHaveLength(1);
  });

  it('still answers ProjectNotFound for an unknown project whose row read fails', async () => {
    const { gate, loader } = gatedPorts([], true);
    const loading = loader.forProject('not-a-uuid', { retired: false, removed: false });
    gate.open();
    await expect(loading).rejects.toBeInstanceOf(ProjectNotFoundError);
  });
});

describe('register answers', () => {
  it('a project register reads the revision counts while the rows load', async () => {
    const { gate, loader } = gatedPorts(['p1']);
    const listing = new ListSubmittals(loader).execute('p1', { logType: 'SD' } as SubmittalListQuery);
    await tick();
    expect(gate.started).toContain('keys:p1');
    gate.open();
    expect((await listing).items).toHaveLength(1);
  });

  it('the portfolio register loads every project in ONE batched read each of settings, rows and corrections (P1)', async () => {
    const { gate, loader } = gatedPorts(['p1', 'p2', 'p3']);
    const listing = new ListPortfolioSubmittals(loader).execute(['p1', 'p2', 'p3'], { logType: 'SD' });
    await tick();
    expect([...gate.started].sort()).toEqual(['corrections:p1,p2,p3', 'projects:p1,p2,p3', 'rows:p1,p2,p3']);
    gate.open();
    const page = await listing;
    expect(page.items.map((s) => s.projectId).sort()).toEqual(['p1', 'p2', 'p3']);
    // The page's revision counts: one read for the projects on the page, not one per project.
    expect(gate.started.filter((s) => s.startsWith('keys:'))).toEqual(['keys:p1,p2,p3']);
  });

  it('an unknown project among the portfolio ids answers ProjectNotFound, as the per-project load does', async () => {
    const { gate, loader } = gatedPorts(['p1']);
    const listing = new ListPortfolioSubmittals(loader).execute(['p1', 'p9'], { logType: 'SD' });
    gate.open();
    await expect(listing).rejects.toBeInstanceOf(ProjectNotFoundError);
  });
});
