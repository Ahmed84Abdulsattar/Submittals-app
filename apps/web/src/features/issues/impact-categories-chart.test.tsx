import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IssueCategoryGroup, IssueListQuery } from '@innovo/contracts';
import { IssuesPage } from './issues-page';
import { concern, fakeClient, impact, page, renderWithApi } from './test-utils';
import { chooseOption } from '@/shared/test/choose-option';

vi.mock('next/navigation', () => ({ usePathname: () => '/issues', useRouter: () => ({ push: vi.fn() }) }));

afterEach(cleanup);

const items: IssueCategoryGroup[] = [
  { category: 'Late approval', open: 3, closed: 1, total: 4 },
  { category: null, open: 2, closed: 0, total: 2 },
];
const TITLE = 'Issues by impact category';

function open(listIssueCategories = vi.fn((type: 'CONCERN' | 'IMPACT') => Promise.resolve({ type, items }))) {
  const listIssues = vi.fn((query?: IssueListQuery) => Promise.resolve(page(query?.type?.[0] === 'IMPACT' ? [impact] : [concern])));
  renderWithApi(<IssuesPage />, fakeClient({ listIssues, listIssueCategories }));
  return { listIssues, listIssueCategories };
}
const toImpact = () => fireEvent.click(screen.getByRole('tab', { name: 'Impact log' }));

describe('Impact log: issues by category (ADR-0023)', () => {
  it('shows the chart on the impact log only, open and closed, with the numbers as a table', async () => {
    const { listIssueCategories } = open();
    await screen.findByText('Crane clash');
    expect(screen.queryByText(TITLE)).toBeNull();
    expect(listIssueCategories).not.toHaveBeenCalled();
    toImpact();
    expect(await screen.findByRole('img', { name: TITLE })).toBeTruthy();
    expect(listIssueCategories).toHaveBeenCalledWith('IMPACT');
    fireEvent.click(screen.getByRole('button', { name: 'Show as table' }));
    const table = screen.getByRole('table', { name: TITLE });
    const rows = within(table).getAllByRole('row').map((r) => [...r.querySelectorAll('th, td')].map((c) => c.textContent));
    expect(rows).toEqual([['Impact category', 'Open', 'Closed'], ['Late approval', '3', '1'], ['No category', '2', '0']]);
  });

  it('keeps the numbers of the whole log when the list is filtered', async () => {
    const { listIssues, listIssueCategories } = open();
    toImpact();
    await screen.findByRole('img', { name: TITLE });
    chooseOption(screen.getByRole('combobox', { name: 'Status' }), 'CLOSED');
    await waitFor(() => expect(listIssues).toHaveBeenLastCalledWith(expect.objectContaining({ status: ['CLOSED'] })));
    expect(listIssueCategories).toHaveBeenCalledTimes(1);
  });

  it('draws nothing while the log is empty, and offers a retry when the counts fail', async () => {
    open(vi.fn((type: 'CONCERN' | 'IMPACT') => Promise.resolve({ type, items: [] })));
    toImpact();
    await screen.findByText('Late drawings');
    await waitFor(() => expect(screen.queryByText(TITLE)).toBeNull());
    cleanup();
    open(vi.fn(() => Promise.reject(new Error('boom'))));
    toImpact();
    expect(await screen.findByText('The impact categories could not be loaded', undefined, { timeout: 8000 })).toBeTruthy();
    expect(screen.getByText('Late drawings')).toBeTruthy();
  });
});
