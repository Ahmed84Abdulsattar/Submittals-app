import { describe, expect, it, vi } from 'vitest';
import type { TransactionRunner } from '../../../database';
import { PrismaReportingUnitOfWork } from '../infrastructure/prisma-month-report.store';
import { ADMIN_ID, createWorld, projectOf } from './reporting.fixture';

const MONTH = '2026-09';

/** The world with a note of every read and write of a close, and whether it happened inside the transaction. */
function watched() {
  const world = createWorld();
  for (const id of ['p1', 'p2']) world.add(projectOf(id));
  const calls: string[] = [];
  let depth = 0;
  vi.spyOn(world.unitOfWork, 'runConsistent').mockImplementation(async (work) => {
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
  watch(world.events, ['publish']);
  return { world, calls };
}

describe('MonthCloser: one state of the database', () => {
  it('reads the project, the figures and the kept rows, and stores them, in one transaction; announces after it', async () => {
    const { world, calls } = watched();
    await world.close.execute({ projectId: 'p1', month: MONTH, closedById: ADMIN_ID });
    expect(calls).toEqual([
      'in find', 'in loadProjectRows', 'in activeFiles', 'in versions', 'in presentLatestRows', 'in saveAll', 'in draft', 'in addVersion',
      'out publish',
    ]);
  });

  it('the portfolio close reads each project once and gives each its own transaction (each in its own job, M4)', async () => {
    const { world, calls } = watched();
    const closeAll = () => world.closeAll.execute({ month: MONTH, closedById: ADMIN_ID, visibleProjectIds: ['p1', 'p2'] });
    expect((await closeAll()).queued.map((q) => q.projectId)).toEqual(['p1', 'p2']);
    expect(calls.filter((c) => c.endsWith('loadProjectRows'))).toEqual([]);
    expect(await world.jobs.drain()).toBe(2);
    expect(calls.filter((c) => c.endsWith('loadProjectRows'))).toEqual(['in loadProjectRows', 'in loadProjectRows']);
    expect(world.unitOfWork.runConsistent).toHaveBeenCalledTimes(2);
    calls.length = 0;
    expect((await closeAll()).queued).toEqual([]);
    expect(await world.jobs.drain()).toBe(0);
    expect(calls.filter((c) => /saveAll|addVersion|publish/.test(c))).toEqual([]);
  });

  it('reads every row fresh, never through the log cache: the cache may hold rows newer than its snapshot (N4)', async () => {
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

  it('asks PostgreSQL for a transaction that keeps its first view of the data', async () => {
    const run = vi.fn((work: () => Promise<unknown>) => work());
    const unitOfWork = new PrismaReportingUnitOfWork({ run } as unknown as TransactionRunner);
    expect(await unitOfWork.runConsistent(() => Promise.resolve(1))).toBe(1);
    expect(run.mock.calls[0]?.slice(1)).toMatchObject([{ isolationLevel: 'RepeatableRead' }]);
    expect(await unitOfWork.run(() => Promise.resolve(2))).toBe(2);
    expect(run.mock.calls[1]).toHaveLength(1);
  });
});
