import type { IssueCategoryGroup } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import type { Clients } from './helpers';
import type { ContractTarget } from './target';

/** Impact log per category (ADR-0023). Other tests and the seed add issues too, so only differences are checked. */
export function describeIssueCategories(clients: Clients, target: ContractTarget): void {
  const { engineer, viewer } = clients;
  const NAME = 'Contract category';
  const groups = async (): Promise<IssueCategoryGroup[]> => (await viewer.listIssueCategories('IMPACT')).items;
  const none = (items: readonly IssueCategoryGroup[]): number => items.find((g) => g.category === null)?.total ?? 0;

  describe('issues per impact category (ADR-0023)', () => {
    it('counts open, reopened and closed issues per category, whatever the spelling', async () => {
      const before = await groups();
      const add = (category: string | null) => engineer.createIssue({ type: 'IMPACT', title: 'Category test', category });
      await add(NAME);
      const closed = await add(NAME);
      const reopened = await add('contract  CATEGORY ');
      await engineer.updateIssue(closed.id, { status: 'CLOSED' });
      await engineer.updateIssue(reopened.id, { status: 'CLOSED' });
      await engineer.updateIssue(reopened.id, { status: 'REOPENED' });
      await add(null);
      const after = await groups();
      expect(after.find((g) => g.category === NAME)).toEqual({ category: NAME, open: 2, closed: 1, total: 3 });
      expect(none(after)).toBe(none(before) + 1);
      expect(after.at(-1)?.category).toBeNull();
    });

    it('adds up to the whole sheet and leaves the other sheet out', async () => {
      await engineer.createIssue({ type: 'CONCERN', title: 'Category test', category: NAME });
      const { total } = await viewer.listIssues({ type: ['IMPACT'] });
      const items = await groups();
      expect(items.reduce((sum, g) => sum + g.total, 0)).toBe(total);
      expect(items.find((g) => g.category === NAME)?.total).toBe(3);
      expect(await viewer.listIssueCategories('CONCERN')).toMatchObject({ type: 'CONCERN' });
    });

    it('refuses several sheets and unknown parameters with 400', async () => {
      for (const query of ['type=IMPACT,CONCERN', 'status=OPEN']) {
        const response = await fetch(`${target.baseUrl}/issues/by-category?${query}`, { headers: target.roles.viewer });
        expect(response.status, query).toBe(400);
      }
    });
  });
}
