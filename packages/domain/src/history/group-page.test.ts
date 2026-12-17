import { describe, expect, it } from 'vitest';
import { pageGroups } from './group-page';

const item = (n: number, over: { title?: string | null; subcontractor?: string | null } = {}) => ({ submittalRef: `SD-${n}`, title: `Door ${n}`, subcontractor: null, ...over });
const many = (n: number) => Array.from({ length: n }, (_, i) => item(i + 1));
const groups = [
  { id: 'NEW', items: many(240) },
  { id: 'REMOVED', items: [item(1, { title: null, subcontractor: 'Al Nasr Metals' }), item(2, { title: null })] },
] as const;
const digest = (query: Parameters<typeof pageGroups<string, ReturnType<typeof item>>>[1]) =>
  pageGroups<string, ReturnType<typeof item>>(groups, query).map((g) => [g.id, g.count, g.found, g.items.map((i) => i.submittalRef)]);

describe('pageGroups', () => {
  it('gives the first page of every group with its complete count', () => {
    const [first, second] = digest({ pageSize: 25 });
    expect(first?.slice(0, 3)).toEqual(['NEW', 240, 240]);
    expect(first?.[3]).toHaveLength(25);
    expect(second).toEqual(['REMOVED', 2, 2, ['SD-1', 'SD-2']]);
  });

  it('reaches every counted row, each once, page after page', () => {
    const refs = Array.from({ length: 10 }, (_, i) => pageGroups(groups, { group: 'NEW', page: i + 1, pageSize: 25 })[0]?.items ?? []).flat();
    expect(refs).toHaveLength(240);
    expect(new Set(refs.map((r) => r.submittalRef)).size).toBe(240);
    expect(pageGroups(groups, { group: 'NEW', page: 11, pageSize: 25 })[0]).toMatchObject({ count: 240, found: 240, items: [] });
  });

  it('searches and turns the page of the group asked for only; the others keep their first page', () => {
    const [first, second] = digest({ group: 'NEW', q: ' sd-24 ', page: 1, pageSize: 25 });
    expect(first).toEqual(['NEW', 240, 2, ['SD-24', 'SD-240']]);
    expect(second).toEqual(['REMOVED', 2, 2, ['SD-1', 'SD-2']]);
  });

  it('finds text of the reference, the title and the subcontractor, in any case', () => {
    expect(digest({ q: 'al nasr', pageSize: 25 })).toEqual([['NEW', 240, 0, []], ['REMOVED', 2, 1, ['SD-1']]]);
    expect(digest({ q: 'DOOR 240', pageSize: 25 })[0]).toEqual(['NEW', 240, 1, ['SD-240']]);
  });
});
