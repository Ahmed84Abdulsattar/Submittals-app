import { describe, expect, it } from 'vitest';
import { SubmittalNotFoundError } from '../domain/errors';
import { AddComment, ListComments } from './comments';
import { RecordingAuditTrail } from '../../../platform/persistence/testing';
import type { CommentRecord, CommentRepository, CommentWindow, RowRepository } from './ports';

const rows = { findById: (_p: string, id: string) => Promise.resolve(id === 's1' ? { id } : null) } as unknown as RowRepository;
const comments: CommentRepository = {
  list: () => Promise.resolve({ items: [], total: 0 }),
  insert: (input) =>
    Promise.resolve({ id: 'c1', submittalId: input.submittalId, author: { id: input.authorId, name: 'Eng' }, body: input.body, createdAt: new Date('2026-10-19T08:00:00Z') }),
};

function setup() {
  const audit = new RecordingAuditTrail();
  const entries = audit.entries;
  const runs: string[] = [];
  const unitOfWork = { run: <T>(work: () => Promise<T>) => (runs.push('tx'), work()) };
  return { entries, runs, add: new AddComment(rows, comments, audit, unitOfWork) };
}

const recordOf = (n: number): CommentRecord => ({
  id: `c${n}`,
  submittalId: 's1',
  author: { id: 'u1', name: 'Eng' },
  body: `Comment ${n}`,
  createdAt: new Date('2026-10-19T08:00:00Z'),
});

/** A thread of `total` comments (c1 the oldest) that hands out only the window asked for, as the port says, and remembers it. */
function thread(total: number) {
  const windows: CommentWindow[] = [];
  const repository: CommentRepository = {
    list: (_p, _s, window) => {
      windows.push(window);
      const latestFirst = Array.from({ length: total }, (_, i) => recordOf(total - i));
      return Promise.resolve({ items: latestFirst.slice(window.skip, window.skip + window.take).reverse(), total });
    },
    insert: comments.insert,
  };
  return { windows, list: new ListComments(rows, repository) };
}

describe('ListComments', () => {
  it('shows the latest comments by default, the newest last, and reports how many there are', async () => {
    const { list, windows } = thread(450);
    const page = await list.execute('p1', 's1');
    expect(windows).toEqual([expect.objectContaining({ skip: 0, take: 50 })]);
    expect(page).toMatchObject({ page: 1, pageSize: 50, total: 450, totalPages: 9 });
    expect(page.items.map((c) => c.id)).toEqual(Array.from({ length: 50 }, (_, i) => `c${401 + i}`));
  });

  it('reaches the older comments page by page, down to the first one', async () => {
    const { list, windows } = thread(450);
    const older = await list.execute('p1', 's1', { page: 2, pageSize: 200 });
    expect(windows).toEqual([expect.objectContaining({ skip: 200, take: 200 })]);
    expect(older.items.map((c) => c.id)).toEqual(Array.from({ length: 200 }, (_, i) => `c${51 + i}`));
    const oldest = await list.execute('p1', 's1', { page: 3, pageSize: 200 });
    expect(oldest.items.map((c) => c.id)).toEqual(Array.from({ length: 50 }, (_, i) => `c${1 + i}`));
    expect(oldest).toMatchObject({ page: 3, total: 450, totalPages: 3 });
  });

  it('refuses an unknown row before reading any comment', async () => {
    const { list, windows } = thread(3);
    await expect(list.execute('p1', 'nope')).rejects.toBeInstanceOf(SubmittalNotFoundError);
    expect(windows).toEqual([]);
  });
});

describe('AddComment', () => {
  it('stores the comment and its comment.created audit entry in one transaction, author from the session', async () => {
    const { add, entries, runs } = setup();
    const made = await add.execute('p1', 's1', 'u1', { body: 'Check the sample' });
    expect(made).toMatchObject({ id: 'c1', author: { id: 'u1' }, body: 'Check the sample' });
    expect(runs).toEqual(['tx']);
    expect(entries).toEqual([
      { projectId: 'p1', actorId: 'u1', action: 'comment.created', entityType: 'comment', entityId: 'c1', before: null, after: { submittalId: 's1' }, reason: null },
    ]);
  });

  it('refuses an unknown row without writing or auditing', async () => {
    const { add, entries } = setup();
    await expect(add.execute('p1', 'nope', 'u1', { body: 'x' })).rejects.toBeInstanceOf(SubmittalNotFoundError);
    expect(entries).toEqual([]);
  });
});
