import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PortfolioSubmittalQuery } from '@innovo/contracts';
import { ToastProvider } from '@innovo/ui';
import { ApiProvider, type ApiClient } from '@/shared/api';
import { mockClient, projectMethods } from '@/shared/project/test-utils';
import { pageOf, project, row, sessionMethods } from '../../test/harness';
import { groupRowsByProject } from './records-groups';
import { SubmittalRecords } from './submittal-records';

vi.mock('next/navigation', async () => (await import('../../test/navigation-mock')).navigationMock);

afterEach(cleanup);

const second = { ...project, id: 'p2', code: 'i125', name: 'Marina Heights' };
const query: PortfolioSubmittalQuery = { logType: 'SD', subcontractor: ['alfuttaim'] };

function renderRecords(overrides: Partial<ApiClient> = {}, scope: PortfolioSubmittalQuery = query) {
  const listPortfolioSubmittals = vi.fn(() =>
    Promise.resolve(pageOf([row({ subcontractor: 'Al Futtaim' }), row({ id: 's9', projectId: 'p2', submittalRef: 'SD-ARC-009' })], 1, 60)),
  );
  const client = mockClient({
    ...projectMethods([project, second]),
    ...sessionMethods(),
    listPortfolioSubmittals,
    getSubmittal: (_p, id) => Promise.resolve(id === 's9' ? row({ id: 's9', projectId: 'p2', submittalRef: 'SD-ARC-009' }) : row()),
    listRevisions: () => Promise.resolve({ items: [row()] }),
    ...overrides,
  });
  render(
    <ApiProvider client={client}>
      <ToastProvider>
        <SubmittalRecords query={scope} caption="Their submittals" />
      </ToastProvider>
    </ApiProvider>,
  );
  return { listPortfolioSubmittals };
}

describe('records across projects (D42)', () => {
  it('lists the rows of every project grouped by project (no project column), paged on the server', async () => {
    const { listPortfolioSubmittals } = renderRecords();
    const table = await screen.findByRole('table', { name: 'Their submittals' });
    expect(await within(table).findByRole('columnheader', { name: 'i125 Marina Heights' })).toBeTruthy();
    expect(within(table).queryByRole('columnheader', { name: 'Project' })).toBeNull();
    expect(within(table).getByText('SD-ARC-009')).toBeTruthy();
    expect(listPortfolioSubmittals).toHaveBeenCalledWith({ ...query, page: 1, pageSize: 25 });

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(listPortfolioSubmittals).toHaveBeenLastCalledWith({ ...query, page: 2, pageSize: 25 }));
  });

  it("opens a row in the register's drawer for its own project", async () => {
    renderRecords();
    const table = await screen.findByRole('table', { name: 'Their submittals' });
    await within(table).findByRole('columnheader', { name: 'i125 Marina Heights' });
    fireEvent.click(within(table).getByText('SD-ARC-009'));
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getAllByText('SD-ARC-009').length).toBeGreaterThan(0);
  });

  it('keeps each project together on a page, in the server order inside a project', () => {
    const a1 = row({ id: 'a1', projectId: 'p1' });
    const b1 = row({ id: 'b1', projectId: 'p2' });
    const a2 = row({ id: 'a2', projectId: 'p1' });
    const b2 = row({ id: 'b2', projectId: 'p2' });
    expect(groupRowsByProject([a1, b1, a2, b2]).map((r) => r.id)).toEqual(['a1', 'a2', 'b1', 'b2']);
  });

  it('drops the project header when the scope is one project', async () => {
    renderRecords({ listPortfolioSubmittals: () => Promise.resolve(pageOf([row({ subcontractor: 'Al Futtaim' })], 1, 1)) }, { ...query, projectIds: ['p1'] });
    const table = await screen.findByRole('table', { name: 'Their submittals' });
    expect(await within(table).findByText(row().submittalRef)).toBeTruthy();
    expect(within(table).queryByRole('columnheader', { name: /^i128/ })).toBeNull();
  });

  it('shows an error with a retry', async () => {
    renderRecords({ listPortfolioSubmittals: () => Promise.reject(new Error('boom')) });
    expect(await screen.findByText('Could not load the submittals', undefined, { timeout: 8000 })).toBeTruthy();
  });
});
