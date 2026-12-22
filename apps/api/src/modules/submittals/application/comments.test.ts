import { describe, expect, it } from 'vitest';
import { SubmittalNotFoundError } from '../domain/errors';
import { AddComment } from './comments';
import { RecordingAuditTrail } from '../../../platform/persistence/testing';
import type { CommentRepository, RowRepository } from './ports';

const rows = { findById: (_p: string, id: string) => Promise.resolve(id === 's1' ? { id } : null) } as unknown as RowRepository;
const comments: CommentRepository = {
  list: () => Promise.resolve([]),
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

describe('AddComment (security review L5)', () => {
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
