import type { RevisionHistory } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { FixedClock } from '../../../platform/clock';
import type { GetRevisionHistory } from './register-queries';
import { GetSubmittalHistory, type StoredChange, type SubmittalChangeStore } from './submittal-history';

const revision = (id: string, rev: number, over: object) => ({
  id, rev, logType: 'SD', dateSubmitted: null, dateReturned: null, consultantCode: null, ...over,
});

describe('GetSubmittalHistory', () => {
  it('puts the stages and the changes of every revision together, each with its revision number', async () => {
    const items = [
      revision('a', 0, { dateSubmitted: '2026-12-01', dateReturned: '2026-12-08', consultantCode: 'C' }),
      revision('b', 1, { dateSubmitted: '2026-12-10' }),
    ] as unknown as RevisionHistory['items'];
    const change: StoredChange = {
      id: 'c1', submittalId: 'b', field: 'dateSubmitted', oldValue: null, newValue: '2026-12-10',
      changedAt: '2026-12-11T06:00:00.000Z', fileName: 'i128 SD Log.xlsx',
    };
    const asked: string[][] = [];
    const store: SubmittalChangeStore = {
      record: () => Promise.resolve(),
      listOf: (ids) => {
        asked.push([...ids]);
        return Promise.resolve([change]);
      },
      listSince: () => Promise.resolve([]),
      listSinceOf: () => Promise.resolve(new Map()),
      newest: () => Promise.resolve(null),
    };
    const revisions = { execute: () => Promise.resolve({ items }) } as unknown as GetRevisionHistory;
    const clock = new FixedClock(new Date('2026-12-15T08:00:00Z'));
    const history = await new GetSubmittalHistory(revisions, store, clock).execute('p1', 'b');
    expect(asked).toEqual([['a', 'b']]);
    expect(history.stages.map((s) => [s.rev, s.holder, s.days])).toEqual([
      [0, 'CONSULTANT', 7], [0, 'CONTRACTOR', 2], [1, 'CONSULTANT', 5],
    ]);
    expect(history.changes).toEqual([expect.objectContaining({ id: 'c1', rev: 1 })]);
    expect(history.changes[0]).not.toHaveProperty('submittalId');
  });
});
