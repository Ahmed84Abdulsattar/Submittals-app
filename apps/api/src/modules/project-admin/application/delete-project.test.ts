import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { FixedClock } from '../../../platform/clock';
import { ProjectBusyError, ProjectToDeleteNotFoundError } from '../domain';
import { DeleteProject, PURGE_TIMEOUT_MS, PreviewProjectDeletion } from './delete-project';
import { RecordingAuditTrail } from '../../../platform/persistence/testing';
import type { UnitOfWorkOptions } from '../../../platform/persistence';
import { ProjectParts } from './project-parts';

const PROJECT = { id: 'p1', code: 'i121', name: 'Marina' };

/** Fakes of the six module purge ports, writing what they do into `steps`. */
function build(options: { readonly syncRunning?: boolean } = {}) {
  const steps: string[] = [];
  const part = (name: string, counts: Record<string, number>, keys?: string[]) => ({
    countsOf: async () => counts,
    purge: async () => (steps.push(name), keys === undefined ? undefined : { storageKeys: keys }),
  });
  const parts = new ProjectParts(
    {
      ...part('projects', { members: 2 }, ['projects/p1/image/u1-banner.webp', 'projects/p1/image/u1-thumb.webp']),
      find: async (id: string) => (id === 'p1' ? PROJECT : null),
    } as never,
    {
      ...part('importing', { files: 2, reviewRows: 1 }, ['log/sd.xlsx']),
      isSyncRunning: async () => (steps.push('lock'), options.syncRunning === true),
    } as never,
    part('submittals', { submittals: 40, comments: 3, corrections: 1, attachments: 1 }, ['att/a.pdf']) as never,
    part('reporting', { monthSnapshots: 2 }) as never,
    part('issues', {}) as never,
    part('lessons', {}) as never,
  );
  const trail = new RecordingAuditTrail();
  const audit = trail.entries;
  const removed: string[][] = [];
  const runs: (UnitOfWorkOptions | undefined)[] = [];
  const transaction = {
    run: async <T>(work: () => Promise<T>, options?: UnitOfWorkOptions) => {
      runs.push(options);
      steps.push('begin');
      return work().then((out) => (steps.push('commit'), out));
    },
  };
  const after = {
    removeStoredBytes: async (keys: readonly string[]) => void removed.push([...keys]),
  };
  const clock = new FixedClock(new Date('2026-11-19T08:00:00Z'));
  const remove = new DeleteProject(parts, transaction, trail, after, clock);
  return { steps, audit, removed, runs, remove, preview: new PreviewProjectDeletion(parts) };
}

const COUNTS = {
  files: 2, reviewRows: 1, submittals: 40, comments: 3, corrections: 1, attachments: 1,
  monthSnapshots: 2, members: 2,
};

describe('PreviewProjectDeletion', () => {
  it("adds up every module's counts; 404 for an unknown project", async () => {
    const { preview } = build();
    expect(await preview.execute('p1')).toEqual(COUNTS);
    await expect(preview.execute('nope')).rejects.toThrow(ProjectToDeleteNotFoundError);
  });
});

describe('DeleteProject', () => {
  it('purges children first in one transaction, audits, then removes stored bytes (photo too)', async () => {
    const { remove, steps, audit, removed, runs } = build();
    await remove.execute('p1', 'admin');
    expect(runs).toEqual([{ timeoutMs: PURGE_TIMEOUT_MS }]);
    expect(steps).toEqual([
      'begin', 'lock', 'submittals', 'reporting', 'issues', 'lessons', 'importing', 'projects', 'commit',
    ]);
    expect(audit).toEqual([
      {
        action: 'project.deleted',
        entityType: 'project',
        entityId: 'p1',
        projectId: 'p1',
        actorId: 'admin',
        after: { code: 'i121', name: 'Marina', at: '2026-11-19T08:00:00.000Z', counts: COUNTS },
      },
    ]);
    expect(removed).toEqual([
      ['att/a.pdf', 'log/sd.xlsx', 'projects/p1/image/u1-banner.webp', 'projects/p1/image/u1-thumb.webp'],
    ]);
  });

  it('refuses while a sync of the project runs: nothing deleted, nothing audited', async () => {
    const { remove, steps, audit, removed } = build({ syncRunning: true });
    await expect(remove.execute('p1', 'admin')).rejects.toThrow(ProjectBusyError);
    expect(steps).toEqual(['begin', 'lock']);
    expect(audit).toEqual([]);
    expect(removed).toEqual([]);
  });

  it('refuses an unknown project', async () => {
    await expect(build().remove.execute('nope', 'admin')).rejects.toThrow(ProjectToDeleteNotFoundError);
  });
});
