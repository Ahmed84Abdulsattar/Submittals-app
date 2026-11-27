import { describe, expect, it } from 'vitest';
import { appliedSets, groupBy, type SetCandidate } from './reference-sets';

/** P1: the batched reader resolves which reference sets apply to each project with the same rules as before. */

const set = (id: string, over: Partial<SetCandidate> = {}): SetCandidate => ({
  id, projectId: null, templateVersionId: 'v1', scopeKey: 'TEMPLATE', statusCodes: 6, ...over,
});

describe('appliedSets', () => {
  const sets = [
    set('t-v1-old'),
    set('t-v2', { templateVersionId: 'v2' }),
    set('t-v1-new'),
    set('own-p1', { projectId: 'p1', scopeKey: 'p1', statusCodes: 0 }),
    set('own-p2', { projectId: 'p2', scopeKey: 'p2', statusCodes: 4 }),
  ];

  it('the project\'s own set for categories and material items; status codes only from an own set that has some', () => {
    expect(appliedSets('p1', 'v1', sets)).toEqual({ lists: 'own-p1', statusCodes: 't-v1-old', disciplines: 't-v1-old' });
    expect(appliedSets('p2', 'v2', sets)).toEqual({ lists: 'own-p2', statusCodes: 'own-p2', disciplines: 't-v2' });
  });

  it('without an own set: the oldest template set of the project\'s version, else the oldest template set', () => {
    expect(appliedSets('p3', 'v2', sets)).toEqual({ lists: 't-v2', statusCodes: 't-v2', disciplines: 't-v2' });
    expect(appliedSets('p3', 'v9', sets)).toEqual({ lists: 't-v1-old', statusCodes: 't-v1-old', disciplines: 't-v1-old' });
    expect(appliedSets('p3', null, sets)).toEqual({ lists: 't-v1-old', statusCodes: 't-v1-old', disciplines: 't-v1-old' });
  });

  it('no sets at all: nothing applies (empty lists)', () => {
    expect(appliedSets('p1', 'v1', [])).toEqual({ lists: null, statusCodes: null, disciplines: null });
    expect(appliedSets('p1', 'v1', [set('own', { projectId: 'p1', scopeKey: 'p1' })])).toEqual({
      lists: 'own', statusCodes: 'own', disciplines: null,
    });
  });
});

describe('groupBy', () => {
  it('groups by key and keeps the order inside each group', () => {
    const rows = [{ k: 'a', n: 1 }, { k: 'b', n: 2 }, { k: 'a', n: 3 }];
    expect([...groupBy(rows, (r) => r.k)]).toEqual([['a', [rows[0], rows[2]]], ['b', [rows[1]]]]);
  });
});
