import { describe, expect, it } from 'vitest';
import { ListIssueCategories } from './issue-categories';
import { MemoryIssues } from './issues.fakes.fixture';

describe('ListIssueCategories (ADR-0023)', () => {
  it('counts the issues of one sheet per category, open and closed, the ones without a category last', async () => {
    const repo = new MemoryIssues();
    const add = (category: string | null, status: 'OPEN' | 'CLOSED' | 'REOPENED', type: 'IMPACT' | 'CONCERN' = 'IMPACT') =>
      repo.create({ type, title: 'Delay', category }, status);
    await add('Late approval', 'OPEN');
    await add('late approval', 'REOPENED');
    await add('Late approval', 'CLOSED');
    await add('Design change', 'CLOSED');
    await add(null, 'OPEN');
    await add('Late approval', 'OPEN', 'CONCERN');
    const list = new ListIssueCategories(repo);
    expect(await list.execute('IMPACT')).toEqual({
      type: 'IMPACT',
      items: [
        { category: 'Late approval', open: 2, closed: 1, total: 3 },
        { category: 'Design change', open: 0, closed: 1, total: 1 },
        { category: null, open: 1, closed: 0, total: 1 },
      ],
    });
    expect((await list.execute('CONCERN')).items).toEqual([{ category: 'Late approval', open: 1, closed: 0, total: 1 }]);
    expect(await new ListIssueCategories(new MemoryIssues()).execute('IMPACT')).toEqual({ type: 'IMPACT', items: [] });
  });
});
