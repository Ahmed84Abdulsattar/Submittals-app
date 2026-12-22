import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IssueListQuery, PortfolioSubmittalQuery, ProjectSummary, SubmittalPage } from '@innovo/contracts';
import { IssuesPage } from '../issues-page';
import { concern, fakeClient, page, renderWithApi } from '../test-utils';
import { chooseOption, optionsOf } from '@/shared/test/choose-option';
import { registerHref } from '@/shared/navigation';

vi.mock('next/navigation', () => ({ usePathname: () => '/issues', useRouter: () => ({ push: vi.fn() }) }));

afterEach(cleanup);

const projects = { items: [{ id: 'p1', code: 'i128', name: 'Wasl' }] as unknown as ProjectSummary[] };
const linked = { projectId: 'p1', logType: 'MS' as const, submittalRef: 'MS-001', submittalId: 's1', title: 'Concrete' };
const found = (refs: string[]) =>
  ({ items: refs.map((submittalRef, i) => ({ id: `f${i}`, projectId: 'p1', logType: 'SD', submittalRef, title: 'Slab', materialDescription: null, drawingTitle: null, materialItem: null })), total: refs.length }) as unknown as SubmittalPage;

function setup(issue = concern) {
  const updateIssue = vi.fn(() => Promise.resolve(issue));
  const listPortfolioSubmittals = vi.fn((query: PortfolioSubmittalQuery) => Promise.resolve(found(query.q === 'none' ? [] : ['SD-010'])));
  renderWithApi(
    <IssuesPage />,
    fakeClient({
      listIssues: (query?: IssueListQuery) => Promise.resolve(page(query?.type?.[0] === 'CONCERN' ? [issue] : [])),
      listProjects: () => Promise.resolve(projects as never),
      listPortfolioSubmittals,
      updateIssue,
    }),
  );
  return { updateIssue, listPortfolioSubmittals };
}
const openDrawer = async () => {
  fireEvent.click(await screen.findByText('Crane clash'));
  return screen.findByRole('dialog');
};

describe('the submittals an issue affects', () => {
  it('finds a submittal by reference, adds it with its project and saves both', async () => {
    const { updateIssue, listPortfolioSubmittals } = setup();
    const dialog = within(await openDrawer());
    fireEvent.click(dialog.getByRole('button', { name: 'Find a submittal' }));
    const search = dialog.getByRole('searchbox', { name: 'Find a submittal' }) as HTMLInputElement;
    expect(search.disabled).toBe(true);
    const project = dialog.getByRole('combobox', { name: 'Project' });
    await waitFor(() => expect((project as HTMLInputElement).disabled).toBe(false));
    expect(optionsOf(project)).toContain('i128 · Wasl');
    chooseOption(project, 'p1');
    fireEvent.change(search, { target: { value: 'sd-010' } });
    fireEvent.click(await dialog.findByRole('button', { name: 'Add SD-010' }));
    expect(listPortfolioSubmittals).toHaveBeenCalledWith({ logType: 'SD', projectIds: ['p1'], q: 'sd-010', pageSize: 8 });
    expect(dialog.getByRole('link', { name: 'Open SD-010 in the register' }).getAttribute('href')).toBe(
      registerHref({ projectId: 'p1', logType: 'SD', openId: 'f0' }),
    );
    expect(within(dialog.getByRole('list', { name: 'Projects: chosen' })).getByText('i128 · Wasl')).toBeTruthy();
    expect(dialog.queryByRole('button', { name: 'Add SD-010' })).toBeNull();
    fireEvent.click(dialog.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(updateIssue).toHaveBeenCalledWith('i1', { projectIds: ['p1'], submittals: [{ projectId: 'p1', logType: 'SD', submittalRef: 'SD-010' }] }),
    );
  });

  it('shows the linked submittals, one that left the log without a link, and takes one away', async () => {
    const { updateIssue } = setup({ ...concern, submittals: [linked, { ...linked, submittalRef: 'MS-002', submittalId: null, title: null }] });
    expect(await screen.findByText('Affects 2 submittals')).toBeTruthy();
    const dialog = within(await openDrawer());
    expect(dialog.getByText(/No longer in the log/)).toBeTruthy();
    expect(dialog.queryByRole('link', { name: 'Open MS-002 in the register' })).toBeNull();
    fireEvent.click(dialog.getByRole('button', { name: 'Remove MS-002' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(updateIssue).toHaveBeenCalledWith('i1', { submittals: [{ projectId: 'p1', logType: 'MS', submittalRef: 'MS-001' }] }));
  });

  it('says when nothing matches', async () => {
    setup({ ...concern, projectIds: ['p1'] });
    const dialog = within(await openDrawer());
    fireEvent.click(dialog.getByRole('button', { name: 'Find a submittal' }));
    fireEvent.change(dialog.getByRole('searchbox', { name: 'Find a submittal' }), { target: { value: 'none' } });
    expect(await dialog.findByText('No submittal matches.')).toBeTruthy();
  });
});
