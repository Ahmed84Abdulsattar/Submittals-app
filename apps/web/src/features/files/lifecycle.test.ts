import { describe, expect, it } from 'vitest';
import type { ImportHistoryEntry } from '@innovo/contracts';
import { groupFiles } from './lib/groups';
import { lifecycleOf } from './lib/lifecycle';
import { fileDetail, fileSummary } from './test-utils';

const entry = (outcome: ImportHistoryEntry['outcome'], at: string): ImportHistoryEntry => ({
  runId: `r-${at}`,
  at,
  by: null,
  trigger: 'UPLOAD',
  outcome,
  counts: { added: 0, changed: 0, removed: 0 },
});

const track = (nodes: ReturnType<typeof lifecycleOf>) => nodes.map((n) => `${n.id}:${n.state}`);

describe('lifecycleOf', () => {
  it('lights In use for the file in use, with what may come next still dark', () => {
    const file = fileDetail({ status: 'IN_USE', history: [entry('IMPORTED', '2026-11-16T09:16:00.000Z')] });
    const nodes = lifecycleOf(file);
    expect(track(nodes)).toEqual(['uploaded:past', 'read:past', 'in-use:current', 'later:future']);
    expect(nodes[0]?.at).toBe(file.uploadedAt);
    expect(nodes[2]?.at).toBe('2026-11-16T09:16:00.000Z');
    expect(nodes[3]?.label).toBe('Replaced / Undone');
  });

  it('ends at Undone with the time of the undo', () => {
    const history = [entry('IMPORTED', '2026-11-16T09:16:00.000Z'), entry('UNDONE', '2026-11-17T10:00:00.000Z')];
    const nodes = lifecycleOf(fileDetail({ status: 'UNDONE', history }));
    expect(track(nodes)).toEqual(['uploaded:past', 'read:past', 'in-use:past', 'undone:current']);
    expect(nodes[3]?.at).toBe('2026-11-17T10:00:00.000Z');
  });

  it('ends at Replaced without a time (the API does not say when)', () => {
    const nodes = lifecycleOf(fileDetail({ status: 'REPLACED' }));
    expect(nodes.at(-1)).toMatchObject({ id: 'replaced', state: 'current', at: null });
  });

  it('stops at Waiting for you and at Refused', () => {
    expect(track(lifecycleOf(fileDetail({ status: 'WAITING' })))).toEqual(['uploaded:past', 'read:past', 'waiting:current']);
    expect(track(lifecycleOf(fileDetail({ status: 'REFUSED' })))).toEqual(['uploaded:past', 'refused:current']);
  });
});

describe('groupFiles', () => {
  it('keeps the API order of groups and puts history last in each stack', () => {
    const groups = groupFiles([
      fileSummary({ id: 'a2', status: 'REPLACED' }),
      fileSummary({ id: 'b1', logType: 'MS' }),
      fileSummary({ id: 'a1', status: 'IN_USE' }),
      fileSummary({ id: 'a0', status: 'UNDONE' }),
    ]);
    expect(groups.map((g) => g.id)).toEqual(['p1:SD', 'p1:MS']);
    expect(groups[0]?.files.map((f) => [f.file.id, f.depth, f.last])).toEqual([
      ['a1', 0, false],
      ['a2', 1, false],
      ['a0', 1, true],
    ]);
  });
});
