import { ApiProvider, type ApiClient } from '@/shared/api';
import type { Issue, IssueListQuery, IssuePage } from '@innovo/contracts';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IssuesPanel } from './issues-panel';

afterEach(cleanup);

const issue = { id: 'i1', type: 'CONCERN', title: 'Crane clash', status: 'OPEN', actionBy: 'Contractor', targetDate: '2026-12-20', resolution: null } as Issue;
const show = (items: Issue[]) => {
  const listIssues = vi.fn<(query?: IssueListQuery) => Promise<IssuePage>>(() => Promise.resolve({ items, page: 1, pageSize: 100, total: items.length, totalPages: 1 } as IssuePage));
  render(
    <ApiProvider client={{ listIssues } as unknown as ApiClient}>
      <IssuesPanel submittalId="s1" />
    </ApiProvider>,
  );
  return listIssues;
};

describe('the issues of a submittal', () => {
  it('lists the issues that name it, with status, owner, target date and how it was solved', async () => {
    const listIssues = show([issue, { ...issue, id: 'i2', title: 'Late steel', status: 'CLOSED', resolution: 'New supplier' }]);
    expect(await screen.findByText('Crane clash')).toBeTruthy();
    expect(listIssues).toHaveBeenCalledWith({ submittalId: 's1', pageSize: 100 });
    expect(screen.getAllByText('Area of concern · Action by Contractor · Target 20 Dec 2026')).toHaveLength(2);
    for (const words of ['Open', 'Closed', 'New supplier']) expect(screen.getByText(words)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to Issues' }).getAttribute('href')).toBe('/issues');
  });

  it('says so when no issue names it', async () => {
    show([]);
    expect(await screen.findByText('No issue names this submittal.')).toBeTruthy();
  });
});
