import { describe, expect, it, vi } from 'vitest';
import type { JobRegistry } from '../../../platform/jobs';
import { CloseMonthJob, CloseMonthJobRegistration, closeMonthJobKey } from './close-month-job';
import type { MonthCloser } from './month-closer';
import { ADMIN_ID, createWorld, projectOf } from './reporting.fixture';

const MONTH = '2026-09';

/** M4: the portfolio close answers at once with what it queued; one job per project closes it on the worker. */
function portfolio() {
  const world = createWorld();
  for (const id of ['p1', 'p2', 'p3']) world.add(projectOf(id));
  world.add(projectOf('p4', { status: 'PENDING' }));
  const noFiles = world.add(projectOf('p5'));
  noFiles.files = [];
  return world;
}
const VISIBLE = ['p1', 'p2', 'p3', 'p4', 'p5'];

describe('ClosePortfolioMonth queues one close job per project (M4)', () => {
  it('queues the visible active projects with an open log, keyed project + month, and closes nothing itself', async () => {
    const world = portfolio();
    await world.close.execute({ projectId: 'p2', month: MONTH, closedById: ADMIN_ID });
    const answer = await world.closeAll.execute({ month: MONTH, closedById: ADMIN_ID, visibleProjectIds: VISIBLE.filter((id) => id !== 'p3') });
    expect(answer).toEqual({ month: MONTH, queued: [{ projectId: 'p1', code: 'P1' }] });
    expect(world.jobs.pending.map(({ name, key, data }) => ({ name, key, data }))).toEqual([
      { name: 'reporting.close-month', key: 'p1:2026-09', data: { projectId: 'p1', month: MONTH, closedById: ADMIN_ID } },
    ]);
    expect((await world.store.versionsOfMonth(['p1'], MONTH)).length).toBe(0);
  });

  it('the jobs close the months as the request used to, by the admin who asked; nothing is queued twice once closed', async () => {
    const world = portfolio();
    await world.closeAll.execute({ month: MONTH, closedById: ADMIN_ID, visibleProjectIds: VISIBLE });
    expect(await world.jobs.drain()).toBe(3);
    const closed = await world.store.versionsOfMonth(VISIBLE, MONTH);
    expect(closed.map((v) => [v.projectId, v.logType, v.trigger, v.closedById])).toEqual([
      ['p1', 'MS', 'CLOSE', ADMIN_ID],
      ['p2', 'MS', 'CLOSE', ADMIN_ID],
      ['p3', 'MS', 'CLOSE', ADMIN_ID],
    ]);
    expect(world.published.filter((e) => e.name === 'reporting.MonthClosed')).toHaveLength(3);
    expect((await world.closeAll.execute({ month: MONTH, closedById: ADMIN_ID, visibleProjectIds: VISIBLE })).queued).toEqual([]);
  });

  it('a month that has not ended is refused at once, before anything is queued', async () => {
    const world = portfolio();
    await expect(world.closeAll.execute({ month: '2026-10', closedById: ADMIN_ID, visibleProjectIds: VISIBLE })).rejects.toMatchObject({
      code: 'MONTH_NOT_ENDED',
    });
    expect(world.jobs.pending).toEqual([]);
  });
});

describe('the reporting.close-month job', () => {
  it('runs one close of a project month at a time', () => {
    expect(CloseMonthJob).toMatchObject({ name: 'reporting.close-month', options: { concurrency: 'one-active' } });
    expect(closeMonthJobKey({ projectId: 'p1', month: MONTH })).toBe('p1:2026-09');
  });

  it('a job whose month is already closed, or whose project is gone, ends without closing anything', async () => {
    const world = portfolio();
    await world.closeAll.execute({ month: MONTH, closedById: ADMIN_ID, visibleProjectIds: ['p1'] });
    await world.close.execute({ projectId: 'p1', month: MONTH, closedById: ADMIN_ID });
    world.projects.delete('p2');
    await world.jobs.send(CloseMonthJob, { projectId: 'p2', month: MONTH, closedById: ADMIN_ID });
    expect(await world.jobs.drain()).toBe(2);
    expect((await world.store.versionsOfMonth(['p1', 'p2'], MONTH)).map((v) => v.projectId)).toEqual(['p1']);
  });

  it('anything else fails the job, so that pg-boss retries it', async () => {
    const handlers = new Map<string, (data: object) => Promise<void>>();
    const registry = { handle: (job: { name: string }, h: (data: object) => Promise<void>) => handlers.set(job.name, h) } as unknown as JobRegistry;
    const error = new Error('connection terminated');
    const closer = { closeOpen: vi.fn(() => Promise.reject(error)) } as unknown as MonthCloser;
    new CloseMonthJobRegistration(registry, closer).onModuleInit();
    await expect(handlers.get(CloseMonthJob.name)?.({ projectId: 'p1', month: MONTH, closedById: ADMIN_ID })).rejects.toBe(error);
  });
});
