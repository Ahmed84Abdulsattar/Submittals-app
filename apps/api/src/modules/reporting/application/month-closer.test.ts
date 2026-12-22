import { describe, expect, it, vi } from 'vitest';
import { CLOSE } from './month-closer';
import { ADMIN_ID, createWorld, projectOf } from './reporting.fixture';

const MONTH = '2026-09';

/** The world with a note of every read and write of a close, and whether it happened inside the transaction. */
function watched() {
  const world = createWorld();
  for (const id of ['p1', 'p2']) world.add(projectOf(id));
  const calls: string[] = [];
  let depth = 0;
  vi.spyOn(world.unitOfWork, 'run').mockImplementation(async (work) => {
    depth += 1;
    try {
      return await work();
    } finally {
      depth -= 1;
    }
  });
  const watch = <T extends object>(target: T, names: readonly (keyof T & string)[]): void => {
    for (const name of names) {
      const original = (Reflect.get(target, name) as (...args: unknown[]) => unknown).bind(target);
      Object.assign(target, {
        [name]: (...args: unknown[]) => {
          calls.push(`${depth > 0 ? 'in' : 'out'} ${name}`);
          return original(...args);
        },
      });
    }
  };
  watch(world.ports.directory, ['find']);
  watch(world.ports.reader, ['loadProjectRows', 'presentLatestRows']);
  watch(world.ports.files, ['activeFiles']);
  watch(world.store, ['versions', 'saveAll']);
  watch(world.reports, ['draft', 'addVersion']);
  return { world, calls };
}

describe('MonthCloser: one state of the database', () => {
  it('reads the project, the figures and the kept rows, and stores them, in one transaction', async () => {
    const { world, calls } = watched();
    await world.close.execute({ projectId: 'p1', month: MONTH, closedById: ADMIN_ID });
    expect(calls).toEqual([
      'in find', 'in loadProjectRows', 'in activeFiles', 'in versions', 'in presentLatestRows', 'in saveAll', 'in draft', 'in addVersion',
    ]);
  });

  it('the portfolio close reads each project once and gives each its own transaction (each in its own job)', async () => {
    const { world, calls } = watched();
    const closeAll = () => world.closeAll.execute({ month: MONTH, closedById: ADMIN_ID, visibleProjectIds: ['p1', 'p2'] });
    expect((await closeAll()).queued.map((q) => q.projectId)).toEqual(['p1', 'p2']);
    expect(calls.filter((c) => c.endsWith('loadProjectRows'))).toEqual([]);
    expect(await world.jobs.drain()).toBe(2);
    expect(calls.filter((c) => c.endsWith('loadProjectRows'))).toEqual(['in loadProjectRows', 'in loadProjectRows']);
    expect(world.unitOfWork.run).toHaveBeenCalledTimes(2);
    calls.length = 0;
    expect((await closeAll()).queued).toEqual([]);
    expect(await world.jobs.drain()).toBe(0);
    expect(calls.filter((c) => /saveAll|addVersion/.test(c))).toEqual([]);
  });

  it('reads every row fresh, never through the log cache: the cache may hold rows newer than its snapshot', async () => {
    const world = createWorld();
    world.add(projectOf('p1'));
    world.add(projectOf('p2'));
    const load = vi.spyOn(world.ports.reader, 'loadProjectRows');
    const present = vi.spyOn(world.ports.reader, 'presentLatestRows');
    await world.close.execute({ projectId: 'p1', month: MONTH, closedById: ADMIN_ID });
    await world.closeAll.execute({ month: MONTH, closedById: ADMIN_ID, visibleProjectIds: ['p1', 'p2'] });
    expect(await world.jobs.drain()).toBe(1);
    expect(load.mock.calls.length).toBeGreaterThan(0);
    expect(present.mock.calls.length).toBeGreaterThan(0);
    expect(load.mock.calls.map((call) => call[2])).toEqual(load.mock.calls.map(() => 'fresh'));
    expect(present.mock.calls.map((call) => call[3])).toEqual(present.mock.calls.map(() => 'fresh'));
  });

  it('asks for a transaction that keeps its first view of the data, with the longer close timeout', async () => {
    const world = createWorld();
    world.add(projectOf('p1'));
    await world.close.execute({ projectId: 'p1', month: MONTH, closedById: ADMIN_ID });
    expect(CLOSE).toEqual({ consistent: true, timeoutMs: 120_000 });
    expect(world.unitOfWork.runs).toEqual([CLOSE]);
  });
});
