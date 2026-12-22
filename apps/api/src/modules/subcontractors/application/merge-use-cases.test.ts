import { beforeEach, describe, expect, it } from 'vitest';
import { ListSubcontractorMerges, MergeSubcontractors, UndoMerge } from './merge-use-cases';
import { MemoryMergeAudit, MemoryMerges, directly } from './merges.fixture';

const ADMIN = 'admin-1';
const input = { from: 'Gulf Stl', into: 'Gulf Steel LLC', reason: 'Same trade licence' };

describe('merging subcontractor names (ADR-0015 A2)', () => {
  let merges: MemoryMerges;
  let audit: MemoryMergeAudit;
  let merge: MergeSubcontractors;
  let undo: UndoMerge;
  beforeEach(() => {
    merges = new MemoryMerges();
    audit = new MemoryMergeAudit();
    merge = new MergeSubcontractors(merges, audit, directly);
    undo = new UndoMerge(merges, audit, directly);
  });

  it('stores the two keys with the names as chosen, and audits who, what and why', async () => {
    const created = await merge.execute(input, ADMIN);
    expect(created).toMatchObject({ from: { key: 'gulfstl', name: 'Gulf Stl' }, into: { key: 'gulfsteel', name: 'Gulf Steel LLC' }, mergedBy: { id: ADMIN } });
    expect((await new ListSubcontractorMerges(merges).execute()).items).toEqual([created]);
    expect(audit.entries).toEqual([
      {
        actorId: ADMIN,
        action: 'subcontractor.merged',
        entityType: 'subcontractor_alias',
        entityId: created.id,
        projectId: null,
        reason: input.reason,
        before: null,
        after: { fromKey: 'gulfstl', fromName: 'Gulf Stl', toKey: 'gulfsteel', toName: 'Gulf Steel LLC' },
      },
    ]);
  });

  it('stores and audits nothing when the merge is refused: the same name, a chain, a cycle', async () => {
    await expect(merge.execute({ ...input, into: 'GULF STL' }, ADMIN)).rejects.toMatchObject({ code: 'SUBCONTRACTOR_MERGE_INVALID' });
    await merge.execute(input, ADMIN);
    for (const [from, into] of [['Gulf Steel', 'Gulf Stl'], ['Gulf Steel', 'Beta'], ['Beta', 'Gulf Stl'], ['gulf stl', 'Beta']] as const)
      await expect(merge.execute({ from, into, reason: 'x' }, ADMIN)).rejects.toMatchObject({ code: 'SUBCONTRACTOR_MERGE_CONFLICT' });
    expect(merges.items).toHaveLength(1);
    expect(audit.entries).toHaveLength(1);
  });

  it('undoes a merge once; the audit keeps what it was', async () => {
    const { id } = await merge.execute(input, ADMIN);
    await undo.execute(id, { reason: 'Two firms after all' }, 'admin-2');
    expect(merges.items).toEqual([]);
    expect(audit.entries[1]).toMatchObject({
      actorId: 'admin-2',
      action: 'subcontractor.merge_undone',
      reason: 'Two firms after all',
      before: { fromKey: 'gulfstl', toName: 'Gulf Steel LLC', reason: input.reason, mergedById: ADMIN },
      after: null,
    });
    await expect(undo.execute(id, { reason: 'again' }, ADMIN)).rejects.toMatchObject({ code: 'SUBCONTRACTOR_MERGE_NOT_FOUND' });
    // The names can be merged again, the other way round too.
    expect((await merge.execute({ from: 'Gulf Steel', into: 'Gulf Stl', reason: 'x' }, ADMIN)).into.key).toBe('gulfstl');
  });
});
